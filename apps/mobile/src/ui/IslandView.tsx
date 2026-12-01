// Draws an island in isometric view, filling the screen like a game world: the server-rendered ground
// plus every placed object, floating in an endless sea. Pinch to zoom and drag to pan, like a map.
// Geometry lives in ./iso (mirrors apps/api/src/island/ground.ts).
//
// The camera runs on the UI thread and follows the fingers exactly; the island is only scaled while
// they move. When they lift, a second copy is laid out at the new zoom (so the pixel art is crisp
// again) and swapped in once drawn, so nothing jumps.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Polygon } from 'react-native-svg';
import * as World from '../../assets/sprites/world';
import { API_URL, type IslandObject } from '../lib/api';
import { GRADE, IslandFX, LIGHT_ART, ScreenGrade, useGradeAnim, type GradeAnim, type Phase } from './fx';
import { canGrade, GradedScene, type Light, type Pool } from './lighting';
import { ISO_H, ISO_W, isoArtSize, isoCell, isoDiamond, isoPoint, MARGIN, TOP_PAD } from './iso';
import { colors } from './theme';
import { Art } from './Art';

const pixelated = Platform.OS === 'web' ? ({ imageRendering: 'pixelated' } as object) : null;
/** The open sea colour of the ground picture (apps/api/src/island/ground.ts), so the sea runs on past it. */
export const SEA = '#0DAFED';

/** Something standing on the island (the Playling), drawn in depth order with the objects. */
export interface Actor {
  x: number;
  y: number;
  /** Its size in points for an island scale k (points per art pixel); k1 is the scale at zoom 1. */
  size(k: number, k1: number): { width: number; height: number };
  render(k: number, k1: number): ReactNode;
  /** Drawn above everything at the actor's head (a speech bubble). */
  overlay?: ReactNode;
  /** The actor draws its own ground shadow (so it can move with it). */
  ownShadow?: boolean;
}

/** How far in fingers can zoom, from the whole island (1) to close up. */
const MAX_ZOOM = 4;

/** Screen geometry the camera needs on the UI thread. */
type Geo = { vw: number; vh: number; l: number; r: number; t: number; b: number; W1: number; H1: number; fit: number; N: number; x0: number; y0: number; size: number };

/**
 * Where the island picture's top-left corner may sit at zoom z. While the island is smaller than the
 * HUD-free area it stays centred there; bigger, it can pan until an edge reaches that area's edge,
 * so you can never zoom or drag out past the island.
 */
function clampCam(z: number, x: number, y: number, g: Geo) {
  'worklet';
  const W = g.W1 * z, H = g.H1 * z, aw = g.vw - g.l - g.r, ah = g.vh - g.t - g.b;
  return {
    x: W <= aw ? g.l + (aw - W) / 2 : Math.min(g.l, Math.max(g.vw - g.r - W, x)),
    y: H <= ah ? g.t + (ah - H) / 2 : Math.min(g.t, Math.max(g.vh - g.b - H, y)),
  };
}

type Buf = 'a' | 'b';

/** An object being carried in build mode: where it would land. */
export type Drag = { id: string; x: number; y: number };

export function IslandView({ size, window: w, objects, groundUrl, viewport, phase, editing = false, selectedId, onTile, onObject, onMoveObject, selectedOverlay, actor, inset, fitInset }: {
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
  /** Drawn just above the selected object (build mode's remove bubble). */
  selectedOverlay?: ReactNode;
  /** Build mode: hold an object, drag it and let go to move it there. Resolves when the move is saved or refused. */
  onMoveObject?(o: IslandObject, x: number, y: number): Promise<unknown>;
  actor?: Actor | null;
  /** Space kept clear round the island for the HUD, in points. */
  inset?: { top: number; bottom: number; left: number; right: number };
  /**
   * The HUD edges that set the zoom-1 scale (the whole island fits between them), if not inset.
   * Build mode passes the island view's edges here so opening the tray keeps the same scale and
   * zoom: the island just pans clear of the tray instead of shrinking to fit above it.
   */
  fitInset?: { top: number; bottom: number; left: number; right: number };
}) {
  const { N, width: artW, height: artH } = isoArtSize(size);
  const pad = inset ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const vw = viewport.width, vh = viewport.height;
  const fitPad = fitInset ?? pad;
  // At zoom 1 the whole island fits between the HUD edges.
  const fit = Math.min((vw - fitPad.left - fitPad.right) / artW, (vh - fitPad.top - fitPad.bottom) / artH);
  const geoNow: Geo = { vw, vh, l: pad.left, r: pad.right, t: pad.top, b: pad.bottom, W1: artW * fit, H1: artH * fit, fit, N, x0: w.x0, y0: w.y0, size };

  // The camera lives on the UI thread: absolute zoom and where the picture's top-left corner is.
  const geo = useSharedValue(geoNow);
  const zoom = useSharedValue(1);
  const start0 = clampCam(1, 0, 0, geoNow);
  const camX = useSharedValue(start0.x), camY = useSharedValue(start0.y);

  // Two copies of the island, each laid out (crisp) at its own zoom and scaled by the camera to the
  // live zoom. Only the front one shows. After a pinch the back copy is laid out at the new zoom and
  // swapped in once it has drawn, so the picture never jumps or flashes.
  const [bufs, setBufs] = useState<Record<Buf, number | null>>({ a: 1, b: null });
  const [front, setFront] = useState<Buf>('a');
  const frontB = useSharedValue(0); // 0: a shows, 1: b shows
  const zA = useSharedValue(1), zB = useSharedValue(1);
  const swap = useSharedValue(0); // 0: idle, 1: laying out a, 2: laying out b

  // A new scale (screen size, fit edges or island size) starts again from the whole island. If only
  // the HUD edges move (opening the build tray), keep the zoom and keep what was in the middle of the
  // free area in the middle of the new one.
  const frameKey = `${vw}x${vh}:${fitPad.top},${fitPad.bottom},${fitPad.left},${fitPad.right}:${size}`;
  const lastFrame = useRef(frameKey);
  useEffect(() => {
    const g0 = geo.get();
    geo.set(geoNow);
    if (lastFrame.current === frameKey) {
      if (g0.l === geoNow.l && g0.r === geoNow.r && g0.t === geoNow.t && g0.b === geoNow.b) return;
      const dx = (geoNow.l - geoNow.r - g0.l + g0.r) / 2, dy = (geoNow.t - geoNow.b - g0.t + g0.b) / 2;
      const c = clampCam(zoom.get(), camX.get() + dx, camY.get() + dy, geoNow);
      camX.set(withTiming(c.x, { duration: 220 }));
      camY.set(withTiming(c.y, { duration: 220 }));
      return;
    }
    lastFrame.current = frameKey;
    const c = clampCam(1, 0, 0, geoNow);
    zoom.set(1);
    camX.set(c.x);
    camY.set(c.y);
    zA.set(1);
    frontB.set(0);
    swap.set(0);
    setBufs({ a: 1, b: null });
    setFront('a');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey, vw, vh, fit, pad.top, pad.bottom, pad.left, pad.right]);

  /** After a gesture: if the zoom changed, lay the back copy out at the new zoom. */
  const settle = useCallback(() => {
    if (swap.get() !== 0) return;
    const fb = frontB.get(), current = fb === 0 ? zA.get() : zB.get(), z = zoom.get();
    if (Math.abs(z - current) < 0.005) return;
    const back: Buf = fb === 0 ? 'b' : 'a';
    (back === 'a' ? zA : zB).set(z);
    swap.set(back === 'a' ? 1 : 2);
    setBufs((bs) => ({ ...bs, [back]: z }));
  }, [swap, frontB, zA, zB, zoom]);
  /** The back copy has drawn: show it, then let the old one go. */
  const onReady = useCallback((buf: Buf, z: number) => {
    if (swap.get() !== (buf === 'a' ? 1 : 2) || (buf === 'a' ? zA : zB).get() !== z) return;
    requestAnimationFrame(() => {
      frontB.set(buf === 'b' ? 1 : 0);
      requestAnimationFrame(() => {
        setFront(buf);
        swap.set(0);
        setBufs((bs) => ({ ...bs, [buf === 'a' ? 'b' : 'a']: null }));
        settle(); // the fingers may have moved on meanwhile
      });
    });
  }, [swap, frontB, zA, zB, settle]);

  // Build mode: hold an object to pick it up, drag, let go to drop it. Hit boxes are each object's
  // sprite rectangle in art pixels, nearest first, so the thing you see under your finger is the one.
  const [drag, setDrag] = useState<Drag | null>(null);
  const boxes = useMemo(() => objects.map((o) => {
    const built = o.kind !== 'landmark' || (o.level ?? 0) > 0, art = World.art[built ? o.art : 'signpost'];
    if (!art) return null;
    const f = o.footprint, front = isoPoint(N, o.x - w.x0 + MARGIN + f, o.y - w.y0 + MARGIN + f);
    return { id: o.id, ox: o.x, oy: o.y, f, x0: front.x - art.w / 2, y0: front.y - art.h - f * 2, x1: front.x + art.w / 2, y1: front.y - f * 2, depth: o.x + o.y + 2 * f };
  }).filter((b) => b !== null).sort((a, b) => b.depth - a.depth), [objects, N, w.x0, w.y0]);
  const hitBoxes = useSharedValue(boxes);
  useEffect(() => {
    hitBoxes.set(boxes);
  }, [boxes, hitBoxes]);
  const carry = useSharedValue({ id: '', f: 1, ox: 0, oy: 0, cx: 0, cy: 0, x: 0, y: 0 });
  const drop = (id: string, x: number, y: number) => {
    const o = objects.find((ob) => ob.id === id);
    if (!o || !onMoveObject || (o.x === x && o.y === y)) return setDrag(null);
    // Keep showing it at the new spot until the island comes back from the server.
    onMoveObject(o, x, y).finally(() => setDrag(null));
  };

  // Gesture bookkeeping on the UI thread (objects captured by worklets are frozen, so these are shared values).
  const active = useSharedValue(0);
  const pinchStart = useSharedValue({ z: 1, x: 0, y: 0, fx: 0, fy: 0, s: 1, rebase: false });
  const panStart = useSharedValue({ x: 0, y: 0 });
  const gesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .onStart((e) => {
        'worklet';
        active.set(active.get() + 1);
        pinchStart.set({ z: zoom.get(), x: camX.get(), y: camY.get(), fx: e.focalX, fy: e.focalY, s: e.scale, rebase: false });
      })
      .onUpdate((e) => {
        'worklet';
        // With one finger lifted the focal point jumps to the remaining finger: ignore those updates,
        // and start afresh from the current view if a second finger comes back.
        if (e.numberOfPointers < 2) {
          pinchStart.set({ ...pinchStart.get(), rebase: true });
          return;
        }
        if (pinchStart.get().rebase) {
          pinchStart.set({ z: zoom.get(), x: camX.get(), y: camY.get(), fx: e.focalX, fy: e.focalY, s: e.scale, rebase: false });
        }
        const st = pinchStart.get();
        const z = Math.min(MAX_ZOOM, Math.max(1, (st.z * e.scale) / st.s)), r = z / st.z;
        // The island point that was under the fingers stays under them (moving fingers also pan).
        const c = clampCam(z, e.focalX - r * (st.fx - st.x), e.focalY - r * (st.fy - st.y), geo.get());
        zoom.set(z);
        camX.set(c.x);
        camY.set(c.y);
      })
      .onEnd(() => {
        'worklet';
        const n = Math.max(0, active.get() - 1);
        active.set(n);
        if (n === 0) scheduleOnRN(settle);
      });
    const pan = Gesture.Pan()
      .minDistance(8)
      .maxPointers(1)
      .onStart(() => {
        'worklet';
        active.set(active.get() + 1);
        panStart.set({ x: camX.get(), y: camY.get() });
      })
      .onUpdate((e) => {
        'worklet';
        const st = panStart.get();
        const c = clampCam(zoom.get(), st.x + e.translationX, st.y + e.translationY, geo.get());
        camX.set(c.x);
        camY.set(c.y);
      })
      .onEnd(() => {
        'worklet';
        const n = Math.max(0, active.get() - 1);
        active.set(n);
        if (n === 0) scheduleOnRN(settle);
      });
    /** Screen point -> island cell and art pixel (worklet copy of ./iso's isoCell). */
    const cellAt = (sx: number, sy: number) => {
      'worklet';
      const g = geo.get(), k = g.fit * zoom.get();
      const ax = (sx - camX.get()) / k, ay = (sy - camY.get()) / k;
      const a = (ax - (g.N * ISO_W) / 2) / (ISO_W / 2), b = (ay - TOP_PAD) / (ISO_H / 2);
      return { ax, ay, x: Math.floor((a + b) / 2) - MARGIN + g.x0, y: Math.floor((b - a) / 2) - MARGIN + g.y0 };
    };
    const move = Gesture.Pan()
      .enabled(editing && !!onMoveObject)
      .activateAfterLongPress(350)
      .onStart((e) => {
        'worklet';
        const c = cellAt(e.x, e.y);
        const hit = hitBoxes.get().find((b) => c.ax >= b.x0 && c.ax <= b.x1 && c.ay >= b.y0 && c.ay <= b.y1);
        if (!hit) {
          carry.set({ ...carry.get(), id: '' });
          return;
        }
        carry.set({ id: hit.id, f: hit.f, ox: hit.ox, oy: hit.oy, cx: c.x, cy: c.y, x: hit.ox, y: hit.oy });
        scheduleOnRN(setDrag, { id: hit.id, x: hit.ox, y: hit.oy });
      })
      .onUpdate((e) => {
        'worklet';
        const cr = carry.get();
        if (!cr.id) return;
        const c = cellAt(e.x, e.y), g = geo.get();
        // Moves by as many cells as the finger did, kept inside the buildable square.
        const x = Math.min(g.x0 + g.size - cr.f, Math.max(g.x0, cr.ox + c.x - cr.cx));
        const y = Math.min(g.y0 + g.size - cr.f, Math.max(g.y0, cr.oy + c.y - cr.cy));
        if (x === cr.x && y === cr.y) return;
        carry.set({ ...cr, x, y });
        scheduleOnRN(setDrag, { id: cr.id, x, y });
      })
      .onEnd(() => {
        'worklet';
        const cr = carry.get();
        if (cr.id) scheduleOnRN(drop, cr.id, cr.x, cr.y);
        carry.set({ ...cr, id: '' });
      })
      .onFinalize((_e, success) => {
        'worklet';
        if (!success && carry.get().id) {
          carry.set({ ...carry.get(), id: '' });
          scheduleOnRN(setDrag, null);
        }
      });
    // Holding (move) and dragging the view (pan) race: whichever starts first wins.
    return Gesture.Simultaneous(pinch, Gesture.Race(move, pan));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, camX, camY, geo, settle, active, pinchStart, panStart, editing, onMoveObject, objects, hitBoxes, carry]);

  // Web: the mouse wheel zooms round the pointer (handy on a computer, where there's no pinch).
  const root = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = root.current as unknown as HTMLElement | null;
    if (!node?.addEventListener) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = node.getBoundingClientRect(), fx = e.clientX - rect.left, fy = e.clientY - rect.top;
      const z0 = zoom.get(), z = Math.min(MAX_ZOOM, Math.max(1, z0 * Math.exp(-e.deltaY * 0.002))), r = z / z0;
      const c = clampCam(z, fx - r * (fx - camX.get()), fy - r * (fy - camY.get()), geo.get());
      zoom.set(z);
      camX.set(c.x);
      camY.set(c.y);
      clearTimeout(timer);
      timer = setTimeout(settle, 150);
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => { node.removeEventListener('wheel', onWheel); clearTimeout(timer); };
  }, [zoom, camX, camY, geo, settle]);

  const styleA = useAnimatedStyle(() => ({
    opacity: frontB.get() === 0 ? 1 : 0,
    transform: [{ translateX: camX.get() }, { translateY: camY.get() }, { scale: zoom.get() / zA.get() }],
  }));
  const styleB = useAnimatedStyle(() => ({
    opacity: frontB.get() === 1 ? 1 : 0,
    transform: [{ translateX: camX.get() }, { translateY: camY.get() }, { scale: zoom.get() / zB.get() }],
  }));

  const grade = useGradeAnim(phase);
  const layerProps = { grade, N, size, w, objects, groundUrl, phase, editing, selectedId, onTile, onObject, actor, artW, artH, k1: fit, drag, selectedOverlay };
  return (
    <GestureDetector gesture={gesture}>
      <View ref={root} style={[StyleSheet.absoluteFill, styles.root]}>
        <ScreenGrade layer="under" phase={phase} grade={grade} width={vw} height={vh} />
        {/* Each copy of the island is drawn in two parts: the scene, then (above the screen-wide grade,
            which only blends at this level) the light it gives off and the bubbles over it. */}
        {(['scene', 'lights'] as const).map((part) => (
          <Fragment key={part}>
            {part === 'lights' ? <ScreenGrade layer="over" phase={phase} width={vw} height={vh} /> : null}
            {(['a', 'b'] as const).map((buf) => {
              const z = bufs[buf];
              if (z === null) return null;
              return (
                <Animated.View
                  key={buf}
                  pointerEvents={buf === front ? 'box-none' : 'none'}
                  style={[{ position: 'absolute', left: 0, top: 0, transformOrigin: 'left top' }, buf === 'a' ? styleA : styleB]}
                >
                  <IslandLayer key={z} {...layerProps} part={part} k={fit * z} onReady={() => onReady(buf, z)} />
                </Animated.View>
              );
            })}
          </Fragment>
        ))}
      </View>
    </GestureDetector>
  );
}

/** One copy of the island picture with everything on it, laid out at k points per art pixel. */
function IslandLayer({ part, grade, N, size, w, objects, groundUrl, phase, editing, selectedId, onTile, onObject, actor, artW, artH, k, k1, drag, selectedOverlay, onReady }: {
  /** scene: the ground, objects and Playling; lights: what glows over them, and bubbles. */
  part: 'scene' | 'lights';
  grade: GradeAnim;
  N: number;
  size: number;
  w: { x0: number; y0: number };
  objects: IslandObject[];
  groundUrl: string;
  phase: Phase;
  editing: boolean;
  selectedId?: string | null;
  onTile?(x: number, y: number): void;
  onObject?(o: IslandObject): void;
  actor?: Actor | null;
  artW: number;
  artH: number;
  k: number;
  k1: number;
  drag: Drag | null;
  selectedOverlay?: ReactNode;
  onReady(): void;
}) {
  const pxW = artW * k, pxH = artH * k;
  const graded = canGrade && grade.active;
  const toScreen = (u: number, v: number) => { const p = isoPoint(N, u, v); return { left: p.x * k, top: p.y * k }; };

  const tap = (e: GestureResponderEvent) => {
    if (!onTile) return;
    // Phones give locationX/Y; the web build's click events give offsetX/Y instead.
    const ne = e.nativeEvent as typeof e.nativeEvent & { offsetX?: number; offsetY?: number };
    const lx = ne.locationX ?? ne.offsetX ?? 0, ly = ne.locationY ?? ne.offsetY ?? 0;
    const { u, v } = isoCell(N, lx / k, ly / k);
    const x = Math.floor(u) - MARGIN + w.x0, y = Math.floor(v) - MARGIN + w.y0;
    if (x >= w.x0 && y >= w.y0 && x < w.x0 + size && y < w.y0 + size) onTile(x, y);
  };

  // A carried object is drawn where it would land, slightly see-through, with its footprint lit.
  const shown = drag ? objects.map((o) => (o.id === drag.id ? { ...o, x: drag.x, y: drag.y } : o)) : objects;
  const selected = shown.find((o) => o.id === (drag?.id ?? selectedId));
  const fx = { N, size, k, objects: shown, origin: w, phase, toScreen, width: pxW, height: pxH, seed: 7 };
  // Back to front: things nearer the bottom corner cover the ones behind. The actor joins the sort.
  type Entry = { depth: number; x: number; node: ReactNode };
  const entries: Entry[] = [];
  const placed = shown.map((o) => {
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
          <Art source={p.art.src} style={[{ width: p.w, height: p.h, opacity: p.o.id === drag?.id ? 0.8 : 1 }, pixelated]} />
        </Pressable>
      ),
    });
  }
  let overlay: ReactNode = null;
  const picked = !drag && selectedOverlay ? placed.find((p) => p.o.id === selectedId) : null;
  const pickedOverlay = picked ? (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: picked.x + picked.w / 2 - 160, width: 320, top: picked.y - 200, height: 200, justifyContent: 'flex-end', alignItems: 'center' }}>
      {selectedOverlay}
    </View>
  ) : null;
  let actorNode: ReactNode = null, actorDepth = Infinity;
  if (actor) {
    const { width: aw, height: ah } = actor.size(k, k1);
    const foot = toScreen(actor.x - w.x0 + MARGIN + 0.5, actor.y - w.y0 + MARGIN + 0.5);
    if (actor.overlay) {
      overlay = (
        <View pointerEvents="none" style={{ position: 'absolute', left: foot.left - 150, width: 300, top: foot.top - ah + 4 * k - 400, height: 400, justifyContent: 'flex-end', alignItems: 'center' }}>
          {actor.overlay}
        </View>
      );
    }
    actorDepth = actor.x + actor.y + 1.5;
    actorNode = (
      <View key="actor" style={{ position: 'absolute', left: foot.left - aw / 2, top: foot.top - ah + 4 * k, width: aw, height: ah }}>
        {actor.ownShadow ? null : <View style={[styles.actorShadow, actorShadowBox(aw, ah, k)]} />}
        {actor.render(k, k1)}
      </View>
    );
    entries.push({ depth: actorDepth, x: actor.x, node: actorNode });
  }
  entries.sort((a, b) => a.depth - b.depth || a.x - b.x);

  // Light (./lighting): lamps lighting the sprites round them, pools of light on the ground, and the
  // sun or moon on every object. Positions at full strength; the grade eases how strong they are.
  const sources = placed.filter((p) => p.o.kind === 'landmark' || LIGHT_ART.test(p.name));
  const light = {
    lights: sources.map((p): Light => {
      const cool = /crystal|obelisk|glow_mushroom|rune_stone/.test(p.name), big = p.o.kind === 'landmark';
      return { x: p.x + p.w / 2, y: p.y + p.h * (big ? 0.45 : 0.3), radius: 64 * k * (big ? 2 : 1.8), strength: big ? 0.45 : 0.9, colour: cool ? [0.55, 0.8, 1] : [1, 0.72, 0.38] };
    }),
    pools: sources.map((p): Pool => {
      const cool = /crystal|obelisk|glow_mushroom|rune_stone/.test(p.name), big = p.o.kind === 'landmark', a = big ? 0.7 : 0.9;
      const c = cool ? [0.55, 0.8, 1] : [1, 0.7, 0.38];
      return { x: p.x + p.w / 2, y: p.y + p.h * 0.84, r: 64 * k * (big ? 1.6 : 1.1), colour: [c[0] * a, c[1] * a, c[2] * a] };
    }),
    key: GRADE[phase].key,
  };

  if (part === 'lights') {
    return (
      <View pointerEvents="box-none" style={{ width: pxW, height: pxH }}>
        <IslandFX layer="over" {...fx} />
        {overlay}
        {pickedOverlay}
      </View>
    );
  }
  const ground = (
    <>
      <Art source={{ uri: `${API_URL}${groundUrl}` }} onLoad={onReady} onError={onReady} style={[StyleSheet.absoluteFill, { width: pxW, height: pxH, opacity: graded ? 0 : 1 }, pixelated]} />
      <Pressable onPress={tap} disabled={!editing} style={StyleSheet.absoluteFill} />
    </>
  );
  const marks = (
    <>
      {editing ? <Grid N={N} size={size} k={k} width={pxW} height={pxH} /> : null}
      {selected ? <Footprint N={N} k={k} u={selected.x - w.x0 + MARGIN} v={selected.y - w.y0 + MARGIN} f={selected.footprint} width={pxW} height={pxH} /> : null}
    </>
  );
  if (!graded) {
    return (
      <View style={{ width: pxW, height: pxH }}>
        {ground}
        <IslandFX layer="under" {...fx} />
        {marks}
        {entries.map((e) => e.node)}
      </View>
    );
  }
  // Graded (dawn, sunset, dusk, night): the plain views stay underneath for touches, and Skia draws the
  // island over them through the time of day's colour matrix, in two parts so the Playling stands
  // between the objects behind it and the ones in front.
  const c = [toScreen(0, 0), toScreen(N, 0), toScreen(N, N), toScreen(0, N)];
  const sea = `M0 0H${pxW}V${pxH}H0Z M${c.map((p) => `${p.left} ${p.top}`).join('L')}Z`;
  const toScene = (list: typeof placed) => list.map((p) => ({ key: p.o.id, src: p.art.src, normal: World.normals[p.name], emissive: World.emissive[p.name], x: p.x, y: p.y, w: p.w, h: p.h, opacity: p.o.id === drag?.id ? 0.8 : 1 }));
  const anim = { matrix: grade.matrix, seaTint: grade.seaTint, glow: grade.glow, keyAmt: grade.keyAmt, unit: k, width: pxW, height: pxH };
  const depthOf = (p: (typeof placed)[number]) => p.o.x + p.o.y + 2 * p.o.footprint;
  const back = placed.filter((p) => depthOf(p) <= actorDepth), front = placed.filter((p) => depthOf(p) > actorDepth);
  return (
    <View style={{ width: pxW, height: pxH }}>
      {ground}
      {entries.filter((e) => e.node !== actorNode).map((e) => e.node)}
      <GradedScene ground={`${API_URL}${groundUrl}`} sea={sea} sprites={toScene(back)} light={light} {...anim} />
      <IslandFX layer="under" {...fx} dim={GRADE[phase].lights > 0.5 ? 0.45 : 0.75} />
      {marks}
      {actorNode}
      {front.length ? <GradedScene sprites={toScene(front)} light={{ ...light, pools: [] }} {...anim} /> : null}
    </View>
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

/** Cells the Playling keeps off: every object's footprint and a one-cell ring round it. */
export function takenCells(objects: IslandObject[]) {
  const taken = new Set<string>();
  for (const o of objects) for (let i = -1; i <= o.footprint; i++) for (let j = -1; j <= o.footprint; j++) taken.add(`${o.x + i},${o.y + j}`);
  return taken;
}

/** A free cell for the Playling to stand on: the nearest one to the middle of the island. */
export function freeSpot(size: number, w: { x0: number; y0: number }, objects: IslandObject[]) {
  const taken = takenCells(objects);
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

/** Where the soft shadow under a standing actor goes, in its own box. */
export const actorShadowBox = (aw: number, ah: number, k: number) => ({ left: aw / 2 - 14 * k, top: ah - 10 * k, width: 28 * k, height: 12 * k, borderRadius: 6 * k });
export const ACTOR_SHADOW = 'rgba(31,23,36,0.28)';

const styles = StyleSheet.create({
  root: { backgroundColor: SEA, overflow: 'hidden' },
  actorShadow: { position: 'absolute', backgroundColor: ACTOR_SHADOW },
});
