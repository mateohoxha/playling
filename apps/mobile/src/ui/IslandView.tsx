// Draws an island in isometric view, filling the screen like a game world: the server-rendered ground
// plus every placed object, floating in an endless sea. Pinch to zoom and drag to pan, like a map.
// Geometry lives in ./iso (mirrors apps/api/src/island/ground.ts).
//
// The camera: while fingers move, the world is only transformed (cheap, on the UI thread). When the
// gesture ends the new zoom is committed and the world is laid out again at its real size, so the
// pixel art is redrawn crisp instead of staying a scaled-up bitmap.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Image, Platform, Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Polygon } from 'react-native-svg';
import * as World from '../../assets/sprites/world';
import { API_URL, type IslandObject } from '../lib/api';
import { IslandFX, LIGHT_ART, lightStrength, type Phase } from './fx';
import { LitObjects, type Light, type LitSprite } from './lighting';
import { isoArtSize, isoCell, isoDiamond, isoPoint, MARGIN } from './iso';
import { colors } from './theme';

const pixelated = Platform.OS === 'web' ? ({ imageRendering: 'pixelated' } as object) : null;
/** The open sea colour of the ground picture (apps/api/src/island/ground.ts), so the sea runs on past it. */
export const SEA = '#0DAFED';

/** Something standing on the island (the Playling), drawn in depth order with the objects. */
export interface Actor {
  x: number;
  y: number;
  /** Its size in points for an island scale k (points per art pixel). */
  size(k: number): { width: number; height: number };
  render(k: number): ReactNode;
  /** Drawn above everything at the actor's head (a speech bubble). */
  overlay?: ReactNode;
}

/** How far in fingers can zoom, from the whole island (1) to close up. */
const MAX_ZOOM = 4;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function IslandView({ size, window: w, objects, groundUrl, viewport, phase, editing = false, selectedId, onTile, onObject, actor, inset }: {
  size: number;
  window: { x0: number; y0: number };
  objects: IslandObject[];
  groundUrl: string;
  /** The area the island fills, in points (usually the whole screen). */
  viewport: { width: number; height: number };
  phase: Phase;
  editing?: boolean;
  selectedId?: string | null;
  onTile?(x: number, y: number): void;
  onObject?(o: IslandObject): void;
  actor?: Actor | null;
  /** Space kept clear round the island at 1x for the HUD, in points. */
  inset?: { top: number; bottom: number; left: number; right: number };
}) {
  const { N, width: artW, height: artH } = isoArtSize(size);
  const pad = inset ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const vw = viewport.width, vh = viewport.height;
  // At zoom 1 the whole island fits between the HUD edges.
  const fit = Math.min((vw - pad.left - pad.right) / artW, (vh - pad.top - pad.bottom) / artH);

  // The world is at least the viewport, with the island centred in the HUD-free area. Effects and
  // objects are laid out in world coordinates, so the light and colour grade cover the open sea too.
  const layout = (z: number) => {
    const k = fit * z, pxW = artW * k, pxH = artH * k;
    const worldW = Math.max(pxW + pad.left + pad.right, vw), worldH = Math.max(pxH + pad.top + pad.bottom, vh);
    return {
      k, pxW, pxH, worldW, worldH,
      offX: Math.round(pad.left + (worldW - pad.left - pad.right - pxW) / 2),
      offY: Math.round(pad.top + (worldH - pad.top - pad.bottom - pxH) / 2),
    };
  };
  const clampCam = (x: number, y: number, L: ReturnType<typeof layout>) => ({ x: clamp(x, vw - L.worldW, 0), y: clamp(y, vh - L.worldH, 0) });

  // Committed camera: zoom and where the world's top-left corner sits on screen.
  const [cam, setCam] = useState(() => { const L = layout(1); return { zoom: 1, x: (vw - L.worldW) / 2, y: (vh - L.worldH) / 2 }; });
  const L = layout(cam.zoom);
  const { k, pxW, pxH, worldW, worldH, offX, offY } = L;
  const toScreen = (u: number, v: number) => { const p = isoPoint(N, u, v); return { left: offX + p.x * k, top: offY + p.y * k }; };

  // A new HUD inset or screen size re-centres the island at the current zoom.
  const frameKey = `${vw}x${vh}:${pad.top},${pad.bottom},${pad.left},${pad.right}:${size}`;
  const lastFrame = useRef(frameKey);
  useEffect(() => {
    if (lastFrame.current === frameKey) return;
    lastFrame.current = frameKey;
    setCam((c) => { const n = layout(c.zoom); return { zoom: c.zoom, x: (vw - n.worldW) / 2, y: (vh - n.worldH) / 2 }; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey]);

  // Live gesture state (UI thread): the world's screen position and a scale on top of the committed zoom.
  const tx = useSharedValue(cam.x), ty = useSharedValue(cam.y), sc = useSharedValue(1);
  const start = useSharedValue({ x: 0, y: 0, s: 1, fx: 0, fy: 0 });
  // Once React has laid the world out at the committed zoom, drop the live transform.
  useLayoutEffect(() => {
    tx.set(cam.x);
    ty.set(cam.y);
    sc.set(1);
  }, [cam, tx, ty, sc]);

  /**
   * Commits the camera. `s`, `x`, `y`: how the world is shown right now (live scale and position;
   * leave x/y out when nothing is live). `factor`: the zoom change (the live scale after a pinch).
   * The island point under (fx, fy) stays put.
   */
  const commit = (s: number, x?: number, y?: number, factor = s, fx = vw / 2, fy = vh / 2) => {
    setCam((c) => {
      const old = layout(c.zoom);
      const cx = x ?? c.x, cy = y ?? c.y;
      const zoom = clamp(c.zoom * factor, 1, MAX_ZOOM);
      const n = layout(zoom);
      // Art pixel under the focal point, before and after.
      const ax = ((fx - cx) / s - old.offX) / old.k, ay = ((fy - cy) / s - old.offY) / old.k;
      return { zoom, ...clampCam(fx - n.offX - ax * n.k, fy - n.offY - ay * n.k, n) };
    });
  };
  const minS = 1 / cam.zoom, maxS = MAX_ZOOM / cam.zoom;
  const bounds = { vw, vh, worldW, worldH };
  const gesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .onStart((e) => {
        'worklet';
        start.set({ x: tx.get(), y: ty.get(), s: sc.get(), fx: e.focalX, fy: e.focalY });
      })
      .onUpdate((e) => {
        'worklet';
        const st = start.get();
        const s = Math.min(maxS, Math.max(minS, st.s * e.scale));
        // Keep the world point that was under the fingers under them (moving fingers also pan).
        tx.set(e.focalX - (s * (st.fx - st.x)) / st.s);
        ty.set(e.focalY - (s * (st.fy - st.y)) / st.s);
        sc.set(s);
      })
      .onEnd(() => {
        'worklet';
        scheduleOnRN(commit, sc.get(), tx.get(), ty.get());
      });
    const pan = Gesture.Pan()
      .minDistance(8)
      .maxPointers(1)
      .onStart(() => {
        'worklet';
        start.set({ x: tx.get(), y: ty.get(), s: sc.get(), fx: 0, fy: 0 });
      })
      .onUpdate((e) => {
        'worklet';
        const st = start.get(), s = sc.get();
        tx.set(Math.min(0, Math.max(bounds.vw - bounds.worldW * s, st.x + e.translationX)));
        ty.set(Math.min(0, Math.max(bounds.vh - bounds.worldH * s, st.y + e.translationY)));
      })
      .onEnd(() => {
        'worklet';
        scheduleOnRN(commit, sc.get(), tx.get(), ty.get());
      });
    return Gesture.Simultaneous(pinch, pan);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minS, maxS, bounds.vw, bounds.vh, bounds.worldW, bounds.worldH, cam]);
  const worldStyle = useAnimatedStyle(() => ({ transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { scale: sc.get() }] }));

  // Web: the mouse wheel zooms round the pointer (handy on a computer, where there's no pinch).
  const root = useRef<ComponentRef<typeof View>>(null);
  const commitRef = useRef(commit);
  useLayoutEffect(() => {
    commitRef.current = commit;
  });
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = root.current as unknown as HTMLElement | null;
    if (!node?.addEventListener) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = node.getBoundingClientRect();
      commitRef.current(1, undefined, undefined, Math.exp(-e.deltaY * 0.002), e.clientX - r.left, e.clientY - r.top);
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [tx, ty]);

  const tap = (e: GestureResponderEvent) => {
    if (!onTile) return;
    // Phones give locationX/Y; the web build's click events give offsetX/Y instead.
    const ne = e.nativeEvent as typeof e.nativeEvent & { offsetX?: number; offsetY?: number };
    const lx = ne.locationX ?? ne.offsetX ?? 0, ly = ne.locationY ?? ne.offsetY ?? 0;
    const { u, v } = isoCell(N, lx / k, ly / k);
    const x = Math.floor(u) - MARGIN + w.x0, y = Math.floor(v) - MARGIN + w.y0;
    if (x >= w.x0 && y >= w.y0 && x < w.x0 + size && y < w.y0 + size) onTile(x, y);
  };

  const selected = objects.find((o) => o.id === selectedId);
  const fx = { N, size, k, objects, origin: w, phase, toScreen, width: worldW, height: worldH, seed: 7 };

  // Back to front: things nearer the bottom corner cover the ones behind. The actor joins the sort.
  type Entry = { depth: number; x: number; node: ReactNode };
  const entries: Entry[] = [];
  const placed = objects.map((o) => {
    const built = o.kind !== 'landmark' || (o.level ?? 0) > 0, name = built ? o.art : 'signpost', art = World.art[name];
    if (!art) return null;
    const f = o.footprint, u = o.x - w.x0 + MARGIN, v = o.y - w.y0 + MARGIN, front = toScreen(u + f, v + f);
    const wDp = art.w * k, hDp = art.h * k;
    return { o, name, art, x: front.left - wDp / 2, y: front.top - hDp - f * 2 * k, w: wDp, h: hDp };
  }).filter((p) => p !== null);
  for (const p of placed) {
    entries.push({
      depth: p.o.x + p.o.y + 2 * p.o.footprint,
      x: p.o.x,
      node: (
        <Pressable
          key={p.o.id}
          disabled={!editing || !onObject}
          pointerEvents={editing && onObject ? 'auto' : 'none'}
          onPress={() => onObject?.(p.o)}
          accessibilityLabel={p.o.name}
          style={{ position: 'absolute', left: p.x, top: p.y, width: p.w, height: p.h }}
        >
          <Image source={p.art.src} style={[{ width: p.w, height: p.h }, pixelated]} />
        </Pressable>
      ),
    });
  }
  let overlay: ReactNode = null;
  if (actor) {
    const { width: aw, height: ah } = actor.size(k);
    const foot = toScreen(actor.x - w.x0 + MARGIN + 0.5, actor.y - w.y0 + MARGIN + 0.5);
    if (actor.overlay) {
      overlay = (
        <View pointerEvents="none" style={{ position: 'absolute', left: foot.left - 150, width: 300, top: foot.top - ah + 4 * k - 400, height: 400, justifyContent: 'flex-end', alignItems: 'center' }}>
          {actor.overlay}
        </View>
      );
    }
    entries.push({
      depth: actor.x + actor.y + 1.5,
      x: actor.x,
      node: (
        <View key="actor" style={{ position: 'absolute', left: foot.left - aw / 2, top: foot.top - ah + 4 * k, width: aw, height: ah }}>
          <View style={[styles.actorShadow, { left: aw / 2 - 14 * k, top: ah - 10 * k, width: 28 * k, height: 12 * k, borderRadius: 6 * k }]} />
          {actor.render(k)}
        </View>
      ),
    });
  }
  entries.sort((a, b) => a.depth - b.depth || a.x - b.x);

  // Real-time lighting after sunset: every light source lights the sprites round it (./lighting).
  const glow = lightStrength(phase);
  const lights: Light[] = glow > 0
    ? placed.filter((p) => p.o.kind === 'landmark' || LIGHT_ART.test(p.name)).map((p) => {
        const cool = /crystal|obelisk|glow_mushroom/.test(p.name), big = p.o.kind === 'landmark';
        return { x: p.x + p.w / 2, y: p.y + p.h * (big ? 0.45 : 0.3), radius: 64 * k * (big ? 2.6 : 2), strength: glow * (big ? 0.9 : 1.3), colour: cool ? [0.55, 0.8, 1] : [1, 0.72, 0.38] };
      })
    : [];
  const lit: LitSprite[] = lights.length
    ? placed.filter((p) => World.normals[p.name]).map((p) => ({ key: p.o.id, albedo: p.art.src, normal: World.normals[p.name], x: p.x, y: p.y, w: p.w, h: p.h }))
    : [];

  return (
    <GestureDetector gesture={gesture}>
      <View ref={root} style={[StyleSheet.absoluteFill, styles.root]}>
        <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: worldW, height: worldH, transformOrigin: 'left top' }, worldStyle]}>
          <Image source={{ uri: `${API_URL}${groundUrl}` }} style={[{ position: 'absolute', left: offX, top: offY, width: pxW, height: pxH }, pixelated]} />
          <IslandFX layer="under" {...fx} />
          <View style={{ position: 'absolute', left: offX, top: offY, width: pxW, height: pxH }}>
            <Pressable onPress={tap} disabled={!editing} style={StyleSheet.absoluteFill}>
              {editing ? <Grid N={N} size={size} k={k} width={pxW} height={pxH} /> : null}
            </Pressable>
            {selected ? <Footprint N={N} k={k} u={selected.x - w.x0 + MARGIN} v={selected.y - w.y0 + MARGIN} f={selected.footprint} width={pxW} height={pxH} /> : null}
          </View>
          {entries.map((e) => e.node)}
          <IslandFX layer="over" {...fx} />
          <LitObjects sprites={lit} lights={lights} width={worldW} height={worldH} />
          {overlay}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const pts = (N: number, k: number, u: number, v: number, f = 1) => isoDiamond(N, u, v, f).map((p) => `${p.x * k},${p.y * k}`).join(' ');

/** The buildable cells as faint diamonds (edit mode). */
function Grid({ N, size, k, width, height }: { N: number; size: number; k: number; width: number; height: number }) {
  const cells = [];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) cells.push(<Polygon key={`${i},${j}`} points={pts(N, k, i + MARGIN, j + MARGIN)} fill="none" stroke="rgba(31,23,36,0.22)" strokeWidth={1} />);
  return <Svg pointerEvents="none" width={width} height={height} style={StyleSheet.absoluteFill}>{cells}</Svg>;
}

/** The selected object's footprint, under it. */
function Footprint({ N, k, u, v, f, width, height }: { N: number; k: number; u: number; v: number; f: number; width: number; height: number }) {
  return (
    <Svg pointerEvents="none" width={width} height={height} style={StyleSheet.absoluteFill}>
      <Polygon points={pts(N, k, u, v, f)} fill="rgba(232,176,74,0.3)" stroke={colors.gold} strokeWidth={2} />
    </Svg>
  );
}

/** A free cell for the Playling to stand on: the nearest one to the middle of the island. */
export function freeSpot(size: number, w: { x0: number; y0: number }, objects: IslandObject[]) {
  const taken = new Set<string>();
  for (const o of objects) for (let i = -1; i <= o.footprint; i++) for (let j = -1; j <= o.footprint; j++) taken.add(`${o.x + i},${o.y + j}`);
  const c = (size - 1) / 2;
  let best: { x: number; y: number } | null = null, bestD = Infinity;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = w.x0 + i, y = w.y0 + j;
    if (taken.has(`${x},${y}`)) continue;
    // Slightly in front of the middle, so the Playling isn't hidden behind a landmark.
    const d = (i - c - 0.5) ** 2 + (j - c - 0.5) ** 2;
    if (d < bestD) { bestD = d; best = { x, y }; }
  }
  return best ?? { x: w.x0 + Math.floor(c), y: w.y0 + Math.floor(c) };
}

const styles = StyleSheet.create({
  root: { backgroundColor: SEA, overflow: 'hidden' },
  actorShadow: { position: 'absolute', backgroundColor: 'rgba(31,23,36,0.28)' },
});
