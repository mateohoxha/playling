import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { schema, type Database } from '../db/database.js';
import { decorations, themes } from '../rules/data.js';
import { balance, costOf, decoration, findSpot, footprint, placementProblem, themeSpot, windowFor, type Placed } from '../rules/island.js';
import { GrowthService } from '../growth/growth.service.js';
import { objectArtName, renderGround, renderIsland } from './ground.js';

/** Bump when ground or object art changes: images are cached as immutable under these keys. */
const ART_VERSION = 6;

type ObjectRow = typeof schema.islandObjects.$inferSelect;
type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
const asPlaced = (r: ObjectRow): Placed & { id: string } => ({ id: r.id, kind: r.kind as Placed['kind'], ref: r.ref, x: r.x!, y: r.y! });
/** Rows on the island. Landmark rows without a spot are earned but still in the tray. */
const onIsland = (rows: ObjectRow[]) => rows.filter((r) => r.x !== null && r.y !== null).map(asPlaced);

const propName = (id: string) => Object.values(decorations.theme_props).flat().find((p) => p.id === id)?.name ?? id;
const PROBLEMS = { outside: "That spot isn't on your island yet.", occupied: 'Something is already there.' };

/** Rendered PNGs, keyed by what they show. Small and bounded. */
class PngCache {
  private map = new Map<string, Buffer>();
  get(key: string, make: () => Buffer) {
    let v = this.map.get(key);
    if (!v) {
      v = make();
      this.map.set(key, v);
      if (this.map.size > 60) this.map.delete(this.map.keys().next().value!);
    }
    return v;
  }
}

@Injectable()
export class IslandService {
  private readonly cache = new PngCache();
  constructor(@InjectDrizzle() private readonly db: Database, private readonly growth: GrowthService) {}

  private async objects(userId: string) {
    return onIsland(await this.db.select().from(schema.islandObjects).where(eq(schema.islandObjects.userId, userId)));
  }

  /**
   * Gives every theme with a started game its corner: two free props near its spot, and a landmark row
   * with no spot yet. The landmark is never placed for the player: once it reaches level 1 it waits in
   * the Decorate tray until they put it where they like. Runs once per theme.
   */
  private async ensureCorners(userId: string, size: number, cornerThemes: string[], built: Set<string>) {
    // One player at a time, so two requests can't both place the same corner.
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'island:' + userId}))`);
      const rows = await tx.select().from(schema.islandObjects).where(eq(schema.islandObjects.userId, userId));
      // Islands from before landmarks waited in the tray had a plot for each unbuilt one: those go back to waiting.
      for (const r of rows) {
        if (r.kind !== 'landmark' || r.x === null || built.has(r.ref)) continue;
        await tx.update(schema.islandObjects).set({ x: null, y: null }).where(eq(schema.islandObjects.id, r.id));
        r.x = null;
        r.y = null;
      }
      await this.fitLandmarks(tx, rows, size);
      const placed = onIsland(rows);
      const have = new Set(rows.filter((o) => o.kind === 'landmark').map((o) => o.ref));
      for (const theme of cornerThemes) {
        if (have.has(theme)) continue;
        const spot = themeSpot(theme);
        const props: Placed[] = [];
        for (const [i, prop] of (decorations.theme_props[theme] ?? []).entries()) {
          const p = findSpot({ kind: 'prop', ref: prop.id }, [...placed, ...props], size, { x: spot.x + 2, y: spot.y + i });
          if (p) props.push({ kind: 'prop', ref: prop.id, ...p });
        }
        const saved = await tx
          .insert(schema.islandObjects)
          .values([{ kind: 'landmark', ref: theme, x: null, y: null, userId }, ...props.map((r) => ({ ...r, userId }))])
          .returning();
        rows.push(...saved);
        placed.push(...onIsland(saved));
      }
      return rows;
    });
  }

  /**
   * Landmarks grew from 2 x 2 to 3 x 3 cells. A landmark stays where the player put it and small
   * things now under it step aside to the nearest free cell; a landmark past the island's edge or on
   * another landmark moves to the nearest spot that fits (or back to the tray if there is none).
   */
  private async fitLandmarks(tx: Tx, rows: ObjectRow[], size: number) {
    const move = async (r: ObjectRow, spot: { x: number; y: number } | null) => {
      await tx.update(schema.islandObjects).set({ x: spot?.x ?? null, y: spot?.y ?? null }).where(eq(schema.islandObjects.id, r.id));
      r.x = spot?.x ?? null;
      r.y = spot?.y ?? null;
    };
    const marks = rows.filter((r) => r.kind === 'landmark' && r.x !== null);
    for (const r of marks) {
      if (r.x === null) continue;
      const me = asPlaced(r), others = onIsland(rows.filter((o) => o.id !== r.id && o.kind === 'landmark'));
      if (placementProblem(me, others, size)) await move(r, findSpot({ kind: 'landmark', ref: r.ref }, others, size, { x: r.x, y: r.y! }));
    }
    for (const r of rows) {
      if (r.kind === 'landmark' || r.x === null) continue;
      const me = asPlaced(r), others = onIsland(rows.filter((o) => o.id !== r.id));
      if (placementProblem(me, others, size) !== 'occupied') continue;
      const spot = findSpot({ kind: me.kind, ref: me.ref }, others, size, { x: r.x, y: r.y! });
      if (spot) await move(r, spot);
    }
  }

  /** The island as its owner sees it, with what can be built. */
  async view(userId: string, code: string) {
    const g = await this.growth.view(userId);
    const corners = g.landmarks.filter((l) => l.corner).map((l) => l.theme);
    const rows = await this.ensureCorners(userId, g.islandSize, corners, new Set(g.landmarks.filter((l) => l.level > 0).map((l) => l.theme)));
    const objects = onIsland(rows);
    const free = balance(g.materials, objects);
    const level = new Map(g.landmarks.map((l) => [l.theme, l]));
    // Built landmarks the player hasn't placed yet: free to place from the Decorate tray.
    const landmarkTray = rows
      .filter((r) => r.kind === 'landmark' && r.x === null && (level.get(r.ref)?.level ?? 0) > 0)
      .map((r) => {
        const l = level.get(r.ref)!;
        return { theme: r.ref, name: l.landmark, themeName: l.name, level: l.level, art: objectArtName({ kind: 'landmark', ref: r.ref, level: l.level }), footprint: footprint({ kind: 'landmark', ref: r.ref }) };
      });
    const w = windowFor(g.islandSize);
    const groundKey = this.groundKey(g.islandSize, objects);
    return {
      size: g.islandSize,
      rings: g.rings,
      window: w,
      groundUrl: `/public/islands/${code}/ground.png?v=${groundKey}`,
      snapshotUrl: `/public/islands/${code}/island.png?v=${this.snapshotKey(g.islandSize, this.drawn(objects, new Map(g.landmarks.filter((l) => l.level > 0).map((l) => [l.theme, l.level] as const))))}`,
      objects: objects.map((o) => this.present(o, level)),
      materials: { earned: g.materials, free },
      catalog: decorations.decorations.map((d) => {
        const cost = costOf(d.id);
        // Shop decorations show in the tray as "coming with the shop" until it opens.
        const affordable = !d.shop && Object.entries(cost).every(([m, n]) => (free[m] ?? 0) >= n);
        return { ...d, shopSet: d.shop ? decorations.shop_sets[d.shop] : null, cost, footprint: footprint({ kind: 'decoration', ref: d.id }), affordable };
      }),
      landmarks: g.landmarks,
      landmarkTray,
      wildcardCredits: g.wildcardCredits,
      wildcardFree: g.wildcardCredits - g.wildcardAssigned,
      nextRingAt: g.islandSize >= 24 ? null : (g.rings + 1) * 2,
      finishes: g.evolution.finishes,
    };
  }

  present(o: Placed & { id: string }, levels: Map<string, { level: number; landmark: string; name: string }>) {
    const l = o.kind === 'landmark' ? levels.get(o.ref) : null;
    return {
      id: o.id, kind: o.kind, ref: o.ref, x: o.x, y: o.y,
      footprint: footprint(o),
      art: objectArtName({ ...o, level: l?.level }),
      name: o.kind === 'landmark' ? (l?.landmark ?? o.ref) : o.kind === 'decoration' ? (decoration(o.ref)?.name ?? o.ref) : propName(o.ref),
      level: l?.level ?? null,
      refund: o.kind === 'decoration' ? costOf(o.ref) : null,
    };
  }

  private groundKey(size: number, objects: Placed[]) {
    const lm = objects.filter((o) => o.kind === 'landmark').map((o) => `${o.ref}${o.x},${o.y}`).sort().join(';');
    return createHash('sha1').update(`${ART_VERSION}|${size}|${lm}`).digest('hex').slice(0, 12);
  }
  /** Landmarks below level 1 show as a signposted plot. */
  private drawn(objects: Placed[], built: Map<string, number>): Placed[] {
    return objects.map((o) =>
      o.kind !== 'landmark' ? o : built.has(o.ref) ? { ...o, level: built.get(o.ref) } : { ...o, kind: 'prop', ref: 'signpost', y: o.y + 1 },
    );
  }
  private snapshotKey(size: number, objects: Placed[]) {
    const all = objects.map((o) => `${o.kind}${o.ref}${o.level ?? ''}${o.x},${o.y}`).sort().join(';');
    return createHash('sha1').update(`${ART_VERSION}|${size}|${all}`).digest('hex').slice(0, 12);
  }

  /** Puts a built landmark from the tray on the island. Landmarks are free. */
  async placeLandmark(userId: string, theme: string, x: number, y: number) {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'island:' + userId}))`);
      const g = await this.growth.view(userId);
      if ((g.landmarks.find((l) => l.theme === theme)?.level ?? 0) < 1) throw new ConflictException({ message: 'Finish a game in that theme to build it first.', reason: 'not_built' });
      const rows = await tx.select().from(schema.islandObjects).where(eq(schema.islandObjects.userId, userId));
      const row = rows.find((r) => r.kind === 'landmark' && r.ref === theme);
      if (row && row.x !== null) throw new ConflictException({ message: "It's already on your island. Hold and drag to move it.", reason: 'placed' });
      const o: Placed = { kind: 'landmark', ref: theme, x, y };
      const problem = placementProblem(o, onIsland(rows), g.islandSize);
      if (problem) throw new ConflictException({ message: PROBLEMS[problem], reason: problem });
      if (row) await tx.update(schema.islandObjects).set({ x, y }).where(eq(schema.islandObjects.id, row.id));
      else await tx.insert(schema.islandObjects).values({ ...o, userId });
    });
  }

  async place(userId: string, ref: string, x: number, y: number) {
    const d = decoration(ref);
    if (!d) throw new BadRequestException('Unknown decoration');
    if (d.shop) throw new ConflictException({ message: `${d.name} comes with the shop, which opens soon.`, reason: 'shop' });
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'island:' + userId}))`);
      const g = await this.growth.view(userId);
      const placed = onIsland(await tx.select().from(schema.islandObjects).where(eq(schema.islandObjects.userId, userId)));
      const o: Placed = { kind: 'decoration', ref, x, y };
      const problem = placementProblem(o, placed, g.islandSize);
      if (problem) throw new ConflictException({ message: PROBLEMS[problem], reason: problem });
      const free = balance(g.materials, placed);
      const short = Object.entries(costOf(ref)).filter(([m, n]) => (free[m] ?? 0) < n);
      if (short.length) throw new ConflictException({ message: `Not enough ${short.map(([m]) => m.replace('_', ' ')).join(' and ')} yet.`, reason: 'materials' });
      const [row] = await tx.insert(schema.islandObjects).values({ ...o, userId }).returning();
      return asPlaced(row);
    });
  }

  /** Moving is always free. Landmarks and props move too. */
  async move(userId: string, id: string, x: number, y: number) {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'island:' + userId}))`);
      const g = await this.growth.view(userId);
      const placed = onIsland(await tx.select().from(schema.islandObjects).where(eq(schema.islandObjects.userId, userId)));
      const me = placed.find((o) => o.id === id);
      if (!me) throw new NotFoundException();
      const problem = placementProblem({ ...me, x, y }, placed.filter((o) => o.id !== id), g.islandSize);
      if (problem) throw new ConflictException({ message: PROBLEMS[problem], reason: problem });
      await tx.update(schema.islandObjects).set({ x, y }).where(eq(schema.islandObjects.id, id));
      return { ...me, x, y };
    });
  }

  /** Removing refunds a decoration in full. A landmark goes back to the tray: it's a trophy and is never lost. */
  async remove(userId: string, id: string) {
    const [row] = await this.db
      .select()
      .from(schema.islandObjects)
      .where(and(eq(schema.islandObjects.id, id), eq(schema.islandObjects.userId, userId)));
    if (!row) throw new NotFoundException();
    if (row.kind === 'landmark') {
      await this.db.update(schema.islandObjects).set({ x: null, y: null }).where(eq(schema.islandObjects.id, id));
      return { removed: id, refund: {} };
    }
    await this.db.delete(schema.islandObjects).where(eq(schema.islandObjects.id, id));
    return { removed: id, refund: row.kind === 'decoration' ? costOf(row.ref) : {} };
  }

  /** Give one wildcard credit (from a finish with no theme) to a theme. */
  async assignWildcard(userId: string, theme: string) {
    if (!themes.some((t) => t.id === theme)) throw new BadRequestException('Unknown theme');
    const g = await this.growth.view(userId);
    if (g.wildcardCredits - g.wildcardAssigned <= 0) throw new ConflictException({ message: 'No wildcard credits left', reason: 'no_wildcards' });
    await this.db
      .insert(schema.wildcardAssignments)
      .values({ userId, theme, credits: 1 })
      .onConflictDoUpdate({ target: [schema.wildcardAssignments.userId, schema.wildcardAssignments.theme], set: { credits: sql`${schema.wildcardAssignments.credits} + 1` } });
    return { theme };
  }

  /** Public, read-only: by creature, for visits. */
  async publicView(userId: string) {
    const g = await this.growth.view(userId);
    // Islands not opened since landmarks grew get the same fix as their owner would see.
    const objects = onIsland(await this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'island:' + userId}))`);
      const rows = await tx.select().from(schema.islandObjects).where(eq(schema.islandObjects.userId, userId));
      await this.fitLandmarks(tx, rows, g.islandSize);
      return rows;
    }));
    const level = new Map(g.landmarks.map((l) => [l.theme, l]));
    return { size: g.islandSize, window: windowFor(g.islandSize), objects: objects.map((o) => this.present(o, level)), landmarks: g.landmarks.filter((l) => l.level > 0), groundKey: this.groundKey(g.islandSize, objects), snapshotKey: this.snapshotKey(g.islandSize, this.drawn(objects, new Map(g.landmarks.filter((l) => l.level > 0).map((l) => [l.theme, l.level] as const)))) };
  }

  async groundPng(userId: string) {
    const g = await this.growth.view(userId);
    const objects = await this.objects(userId);
    const landmarks = objects.filter((o) => o.kind === 'landmark');
    return this.cache.get(`g:${this.groundKey(g.islandSize, objects)}`, () => renderGround(g.islandSize, landmarks));
  }

  async snapshotPng(userId: string) {
    const g = await this.growth.view(userId);
    const objects = this.drawn(await this.objects(userId), new Map(g.landmarks.filter((l) => l.level > 0).map((l) => [l.theme, l.level] as const)));
    return this.cache.get(`s:${this.snapshotKey(g.islandSize, objects)}`, () => renderIsland(g.islandSize, objects));
  }
}
