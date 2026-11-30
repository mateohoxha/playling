// The island's panels: stats (growth, landmarks, materials) and the build-mode tray and cards.
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as World from '../../assets/sprites/world';
import { Icon, NineSlice } from '../ui/NineSlice';
import { GENRE_SHORT, landmarkArt, MATERIAL_GENRE, MATERIAL_NAMES, THEMES, type Island, type IslandObject, type Me } from '../lib/api';
import { Bar, Chip, GoldButton, Panel, PixelText, SectionTitle } from '../ui/components';
import { colors } from '../ui/theme';
import { Art } from '../ui/Art';

export type Mode = { kind: 'view' } | { kind: 'edit' } | { kind: 'place'; ref: string; landmark?: boolean } | { kind: 'move'; id: string };
export const costText = (cost: Record<string, number>) => Object.entries(cost).map(([m, n]) => `${n} ${MATERIAL_NAMES[m] ?? m}`).join(' + ');

/** The Stats panel: how the island grows, its landmarks and materials, and the library behind it all. */
export function StatsSheet({ me, island, onWildcard }: { me: Me; island: Island | null; onWildcard(theme: string): void }) {
  const g = me.growth!;
  return (
    <>
      <View style={styles.statRow}>
        <Stat icon="check" n={g.evolution.finishes} label="finished" />
        <Stat icon="star" n={g.evolution.genresPlayed} label="genres" />
        <Stat icon="gift" n={g.items.length} label="items" />
        <Stat icon="map" n={g.landmarks.filter((l) => l.level > 0).length} label="landmarks" />
      </View>
      {island ? (
        <>
          <Panel>
            <SectionTitle>{`Island · ${island.size} × ${island.size}`}</SectionTitle>
            {island.nextRingAt ? (
              <>
                <PixelText style={styles.small}>Grows at {island.nextRingAt} finished games ({island.finishes} so far)</PixelText>
                <Bar value={island.finishes} max={island.nextRingAt} color={colors.mint} />
              </>
            ) : (
              <PixelText style={styles.small}>Full size for now.</PixelText>
            )}
          </Panel>
          <Landmarks island={island} onWildcard={onWildcard} />
          <Materials island={island} />
        </>
      ) : (
        <PixelText style={styles.small}>Loading your island…</PixelText>
      )}
      <Panel>
        <SectionTitle>Library</SectionTitle>
        <PixelText style={styles.small}>
          {me.library.gamesStarted} games played across {me.library.genresPlayed} genres
          {me.library.topGenres.length ? `, mostly ${me.library.topGenres.slice(0, 2).map((t) => t.name).join(' and ')}` : ''}.
        </PixelText>
      </Panel>
    </>
  );
}

function Stat({ icon, n, label }: { icon: string; n: number; label: string }) {
  return (
    <NineSlice name="slot" style={{ flex: 1 }} contentStyle={{ alignItems: 'center', gap: 2 }}>
      <Icon name={icon} size={24} />
      <PixelText bold style={{ fontSize: 22, color: colors.goldLight }}>{n}</PixelText>
      <PixelText style={{ fontSize: 13, color: colors.parchment }}>{label}</PixelText>
    </NineSlice>
  );
}

type Deco = Island['catalog'][number];
/** Tab row above the decorations, then the tiles. TRAY_HEIGHT is what Game reserves for the tray. */
export const TRAY_HEIGHT = 146;

/**
 * Build mode's tray along the bottom. Decorations made of materials you have earned come first; the rest
 * follow as locked tiles that say which genre unlocks them. Tabs filter by material and show how much of it is free.
 * Decorations you can build now come first; the others show what they cost, with the short part in red.
 */
export function DecorTray({ island, placing, onPick, startTab = null }: { island: Island; placing: string | null; onPick(ref: string, landmark?: boolean): void; startTab?: string | null }) {
  const [tab, setTab] = useState<string | null>(startTab);
  const landmarks = island.landmarkTray;
  const known = (m: string) => (island.materials.earned[m] ?? 0) > 0;
  const mats = Object.keys(MATERIAL_NAMES).filter(known);
  // Shop decorations live on their own tab until the shop opens.
  const shopItems = island.catalog.filter((d) => d.shop);
  const catalog = island.catalog.filter((d) => !d.shop);
  const visible = catalog.filter((d) => d.materials.every(known));
  const active = tab === LANDMARKS ? (landmarks.length ? LANDMARKS : null) : tab === SHOP ? SHOP : tab && mats.includes(tab) ? tab : null;
  const locked = (active === LANDMARKS || active === SHOP ? [] : catalog)
    .filter((d) => !d.materials.every(known) && (!active || d.materials.includes(active)))
    .sort((a, b) => a.materials.filter((m) => !known(m)).length - b.materials.filter((m) => !known(m)).length || sizeRank[a.size] - sizeRank[b.size]);
  const shown = (active === LANDMARKS || active === SHOP ? [] : visible)
    .filter((d) => !active || d.materials.includes(active))
    .sort((a, b) => Number(b.affordable) - Number(a.affordable) || sizeRank[a.size] - sizeRank[b.size]);
  return (
    <View style={styles.tray}>
      {mats.length || landmarks.length || shopItems.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.tabs}>
          <TrayTab label="All decorations" on={!active} onPress={() => setTab(null)}>
            <PixelText bold style={[styles.tabText, !active && styles.tabTextOn]}>All</PixelText>
          </TrayTab>
          {landmarks.length ? (
            <TrayTab label={`Landmarks, ${landmarks.length} to place`} on={active === LANDMARKS} onPress={() => setTab(LANDMARKS)}>
              <Icon name="map" size={20} />
              <PixelText bold style={[styles.tabText, active === LANDMARKS && styles.tabTextOn]}>{landmarks.length}</PixelText>
            </TrayTab>
          ) : null}
          {mats.map((m) => (
            <TrayTab key={m} label={`${MATERIAL_NAMES[m]}, ${island.materials.free[m] ?? 0} free`} on={active === m} onPress={() => setTab(m)}>
              <Icon name={`mat_${m}`} size={20} />
              <PixelText bold style={[styles.tabText, active === m && styles.tabTextOn]}>{island.materials.free[m] ?? 0}</PixelText>
            </TrayTab>
          ))}
          {shopItems.length ? (
            <TrayTab label={`Shop, ${shopItems.length} decorations coming soon`} on={active === SHOP} onPress={() => setTab(SHOP)}>
              <Icon name="gift" size={20} />
              <PixelText bold style={[styles.tabText, active === SHOP && styles.tabTextOn]}>Shop</PixelText>
            </TrayTab>
          ) : null}
        </ScrollView>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={styles.tiles}>
        {(!active || active === LANDMARKS) ? landmarks.map((l) => (
          <LandmarkTile key={l.theme} l={l} selected={placing === l.theme} onPick={() => onPick(l.theme, true)} />
        )) : null}
        {active === SHOP ? shopItems.map((d) => <ShopTile key={d.id} d={d} />) : null}
        {!mats.length && active !== LANDMARKS && active !== SHOP ? (
          <NineSlice name="panel_inset" style={styles.empty} contentStyle={styles.emptyInner}>
            <Icon name="tab_games" size={32} />
            <PixelText style={styles.emptyText}>Play a game to earn your first materials. Each genre gives its own.</PixelText>
          </NineSlice>
        ) : null}
        {shown.map((d) => <DecoTile key={d.id} d={d} island={island} selected={placing === d.id} onPick={onPick} />)}
        {locked.length ? (
          <NineSlice name="panel_inset" style={styles.discover} contentStyle={styles.discoverInner}>
            <Icon name="lock" size={24} />
            <PixelText bold style={styles.discoverN}>{locked.length} to discover</PixelText>
            <PixelText style={styles.discoverHint}>Play new genres</PixelText>
          </NineSlice>
        ) : null}
        {locked.map((d) => <LockedTile key={d.id} d={d} missing={d.materials.filter((m) => !known(m))} />)}
      </ScrollView>
    </View>
  );
}
const sizeRank = { small: 0, medium: 1, large: 2 } as const;
const LANDMARKS = 'landmarks';
const SHOP = 'shop';

/** A shop decoration: shown so players can look forward to it, not placeable until the shop opens. */
function ShopTile({ d }: { d: Deco }) {
  const art = World.art[d.id];
  return (
    <View style={{ width: 96 }} accessibilityLabel={`${d.name}, ${d.shopSet ?? 'shop'} set, coming with the shop`}>
      <NineSlice name="slot" contentStyle={styles.decoInner}>
        {art ? <Art source={art.src} style={{ width: 36, height: 36 }} resizeMode="contain" /> : null}
        <PixelText numberOfLines={1} style={styles.decoName}>{d.name}</PixelText>
        <PixelText numberOfLines={1} style={[styles.unlock, { color: colors.goldLight }]}>{d.shopSet ?? 'Shop'}</PixelText>
      </NineSlice>
      <View style={styles.canBuild} pointerEvents="none"><Icon name="gift" size={16} /></View>
    </View>
  );
}

/** A built landmark waiting to be placed: free, always first in the tray. */
function LandmarkTile({ l, selected, onPick }: { l: Island['landmarkTray'][number]; selected: boolean; onPick(): void }) {
  const art = World.art[l.art];
  return (
    <Pressable onPress={onPick} style={{ width: 96 }} accessibilityLabel={`${l.name}, landmark, free to place`}>
      <NineSlice name={selected ? 'slot_selected' : 'slot_gilded'} contentStyle={styles.decoInner}>
        {art ? <Art source={art.src} style={{ width: 36, height: 36 }} resizeMode="contain" /> : null}
        <PixelText numberOfLines={1} style={styles.decoName}>{l.name}</PixelText>
        <PixelText bold style={[styles.costN, { color: colors.mint }]}>Free</PixelText>
      </NineSlice>
      <View style={styles.canBuild} pointerEvents="none"><Icon name="star" size={16} /></View>
    </Pressable>
  );
}

function TrayTab({ on, label, onPress, children }: { on: boolean; label: string; onPress(): void; children: ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }} hitSlop={{ top: 4, bottom: 4 }}>
      <NineSlice name={on ? 'chip_on' : 'chip'} contentStyle={styles.tabInner}>{children}</NineSlice>
    </Pressable>
  );
}

/** A decoration whose material you haven't earned yet: a shadow of it, and the genres that unlock it. */
function LockedTile({ d, missing }: { d: Deco; missing: string[] }) {
  const art = World.art[d.id];
  const genres = missing.map((m) => GENRE_SHORT[MATERIAL_GENRE[m]] ?? m);
  return (
    <View style={{ width: 96 }} accessibilityLabel={`${d.name}, locked. Play ${genres.join(' and ')} games to unlock.`}>
      <NineSlice name="slot" contentStyle={styles.decoInner}>
        {art ? <Art source={art.src} style={{ width: 36, height: 36, tintColor: colors.night, opacity: 0.7 }} resizeMode="contain" /> : null}
        <PixelText numberOfLines={1} style={[styles.decoName, { color: colors.muted }]}>{d.name}</PixelText>
        <View style={styles.cost}>
          {missing.map((m) => (
            <View key={m} style={styles.costPart}>
              <Icon name={`mat_${m}`} size={16} />
              <PixelText numberOfLines={1} style={styles.unlock}>{missing.length > 1 ? '' : GENRE_SHORT[MATERIAL_GENRE[m]]}</PixelText>
            </View>
          ))}
        </View>
      </NineSlice>
      <View style={styles.canBuild} pointerEvents="none"><Icon name="lock" size={16} /></View>
    </View>
  );
}

function DecoTile({ d, island, selected, onPick }: { d: Deco; island: Island; selected: boolean; onPick(ref: string): void }) {
  const art = World.art[d.id];
  const parts = Object.entries(d.cost);
  return (
    <Pressable
      disabled={!d.affordable}
      onPress={() => onPick(d.id)}
      style={{ width: 96 }}
      accessibilityLabel={`${d.name}, ${costText(d.cost)}${d.affordable ? ', can build' : ', not enough materials'}`}
    >
      <NineSlice name={selected ? 'slot_selected' : d.affordable ? 'slot_gilded' : 'slot'} contentStyle={styles.decoInner}>
        {art ? <Art source={art.src} style={[{ width: 36, height: 36 }, !d.affordable && { opacity: 0.5 }]} resizeMode="contain" /> : null}
        <PixelText numberOfLines={1} style={[styles.decoName, !d.affordable && { color: colors.muted }]}>{d.name}</PixelText>
        <View style={styles.cost}>
          {parts.map(([m, n]) => (
            <View key={m} style={styles.costPart}>
              <Icon name={`mat_${m}`} size={16} />
              <PixelText bold style={[styles.costN, { color: d.affordable ? colors.goldLight : (island.materials.free[m] ?? 0) >= n ? colors.parchment : colors.danger }]}>{n}</PixelText>
            </View>
          ))}
        </View>
      </NineSlice>
      {d.affordable ? (
        <View style={styles.canBuild} pointerEvents="none"><Icon name="check" size={16} /></View>
      ) : null}
    </Pressable>
  );
}

/** Build mode: a small bubble for the object you tapped, with Remove (landmarks always stay). */
export function RemoveBubble({ selected, busy, onRemove, onClose }: { selected: IslandObject; busy: boolean; onRemove(): void; onClose(): void }) {
  const landmark = selected.kind === 'landmark';
  return (
    <NineSlice name="button_wood" contentStyle={styles.bubble}>
      <View style={{ maxWidth: 170 }}>
        <PixelText bold numberOfLines={1} style={{ fontSize: 14, color: colors.parchment }}>{selected.name}</PixelText>
        <PixelText numberOfLines={1} style={{ fontSize: 13, color: colors.cream }}>
          {landmark ? 'Back to your tray' : selected.kind === 'prop' ? 'Free to remove' : `Refunds ${costText(selected.refund ?? {})}`}
        </PixelText>
      </View>
      <Pressable onPress={onRemove} disabled={busy} accessibilityRole="button" accessibilityLabel={landmark ? `Put ${selected.name} back in the tray` : `Remove ${selected.name}`} hitSlop={6}>
        {({ pressed }) => (
          <NineSlice name={landmark ? (pressed ? 'button_wood_pressed' : 'button_wood') : pressed ? 'button_ember_pressed' : 'button_ember'} style={{ width: 40, height: 40 }} contentStyle={styles.iconBtn}>
            <Icon name={landmark ? 'back' : 'trash'} size={24} />
          </NineSlice>
        )}
      </Pressable>
      <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={6}>
        <Icon name="close" size={24} />
      </Pressable>
    </NineSlice>
  );
}

function Materials({ island }: { island: Island }) {
  const entries = Object.entries(island.materials.earned);
  return (
    <Panel>
      <SectionTitle>Materials</SectionTitle>
      <PixelText style={styles.small}>Each genre you play gives its own material.</PixelText>
      <View style={styles.matGrid}>
        {entries.map(([m, earned]) => (
          <View key={m} style={styles.matCell}>
            <Icon name={`mat_${m}`} size={32} />
            <PixelText style={styles.small}>{MATERIAL_NAMES[m] ?? m}</PixelText>
            <PixelText bold style={{ color: island.materials.free[m] > 0 ? colors.goldLight : colors.muted }}>
              {island.materials.free[m]}<PixelText style={styles.tiny}> / {earned}</PixelText>
            </PixelText>
          </View>
        ))}
      </View>
    </Panel>
  );
}

/** All 10 landmarks: the ones you're building first, then the rest with the kind of game that builds each. */
function Landmarks({ island, onWildcard }: { island: Island; onWildcard(theme: string): void }) {
  const [assigning, setAssigning] = useState(false);
  const all = [...island.landmarks].sort((a, b) => b.level - a.level || Number(b.corner) - Number(a.corner) || b.credits - a.credits);
  const built = all.filter((l) => l.level > 0).length;
  const waiting = new Set(island.landmarkTray.map((l) => l.theme));
  return (
    <Panel>
      <SectionTitle>{`Landmarks · ${built} of ${all.length} built`}</SectionTitle>
      <PixelText style={styles.small}>Finishing a game builds its theme’s landmark: level 1 at 1 game, 2 at 3, 3 at 6. New landmarks wait in the Decorate tray so you choose where they go.</PixelText>
      {all.map((l) => {
        const left = l.nextLevelAt ? l.nextLevelAt - l.credits : 0;
        const games = `${left} more ${l.name} game${left === 1 ? '' : 's'}`;
        const where = waiting.has(l.theme) ? ' · waiting in your Decorate tray' : '';
        const status = (!l.nextLevelAt ? `Level ${l.level} · fully built`
          : l.level ? `Level ${l.level} · finish ${games} for level ${l.level + 1}`
          : l.corner ? `Corner started · finish a ${l.name} game to build it`
          : `Finish a ${l.name} game to build it`) + where;
        return (
          <View key={l.theme} style={[styles.landmark, !l.corner && { opacity: 0.6 }]}>
            <View style={[styles.landmarkIcon, { borderColor: l.level ? colors.gold : colors.woodDark }]}>
              {World.art[landmarkArt(l.theme, l.level)] ? <Art source={World.art[landmarkArt(l.theme, l.level)].src} style={{ width: 68, height: 68 }} resizeMode="contain" /> : null}
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <PixelText style={styles.small}>
                <PixelText bold style={{ fontSize: 14, color: l.level ? colors.goldLight : colors.parchment }}>{l.landmark}</PixelText>
                <PixelText style={styles.tiny}>  {l.name}</PixelText>
              </PixelText>
              <PixelText style={styles.tiny}>{status}</PixelText>
              {l.corner && l.nextLevelAt ? <Bar value={l.credits} max={l.nextLevelAt} color={colors.mint} /> : null}
            </View>
          </View>
        );
      })}
      {island.wildcardFree > 0 ? (
        <View style={{ gap: 8 }}>
          <PixelText style={{ color: colors.goldLight }}>
            You have {island.wildcardFree} wildcard credit{island.wildcardFree === 1 ? '' : 's'} from games with no theme.
          </PixelText>
          {assigning ? (
            <View style={styles.chips}>
              {THEMES.filter((t) => t.id !== 'wildcard').map((t) => (
                <Chip key={t.id} label={t.name} onPress={() => { onWildcard(t.id); setAssigning(false); }} />
              ))}
            </View>
          ) : (
            <GoldButton kind="plain" label="Give to a theme" onPress={() => setAssigning(true)} />
          )}
        </View>
      ) : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  statRow: { flexDirection: 'row', gap: 6 },
  bubble: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tray: { flex: 1, gap: 4 },
  tabs: { gap: 4, alignItems: 'center' },
  tabInner: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 2, minHeight: 20 },
  tabText: { fontSize: 14, color: colors.parchment },
  tabTextOn: { color: colors.woodDark },
  tiles: { gap: 6, alignItems: 'flex-end' },
  cost: { flexDirection: 'row', gap: 4, justifyContent: 'center' },
  costPart: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  costN: { fontSize: 13 },
  canBuild: { position: 'absolute', top: 2, right: 2 },
  empty: { width: 260, height: 100 },
  emptyInner: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  emptyText: { flex: 1, fontSize: 13, color: colors.parchment },
  unlock: { fontSize: 13, color: colors.parchment },
  discover: { width: 96, height: 100 },
  discoverInner: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  discoverN: { fontSize: 13, color: colors.goldLight, textAlign: 'center' },
  discoverHint: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  small: { fontSize: 14, color: colors.parchment },
  tiny: { fontSize: 12, color: colors.muted },
  decoInner: { alignItems: 'center', gap: 0 },
  decoName: { fontSize: 13, color: colors.cream },
  matGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  matCell: { width: '31%', backgroundColor: colors.woodDark, padding: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  landmark: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  landmarkIcon: { width: 56, height: 56, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.night, borderWidth: 2, borderRadius: 4 },
  chip: { borderWidth: 2, borderColor: colors.woodLight, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: colors.woodDark },
});
