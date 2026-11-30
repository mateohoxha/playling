// Modern effects on top of the pixel art: time-of-day light on the island (see GRADE), animated water and grass,
// light pools at night, drifting particles, and a glow for gilded items.
// Everything here is decoration (pointerEvents="none") and deterministic per island, so a
// visit looks the same for everyone at the same hour.
import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useDerivedValue, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop, Circle, Ellipse } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { Canvas, ColorMatrix, Group, Paint, Rect as SkRect } from '@shopify/react-native-skia';
import { canGrade } from './lighting';

// ---------------------------------------------------------------------------------------------
// Time of day

export type Phase = 'dawn' | 'day' | 'golden' | 'dusk' | 'night';
export const PHASES: Phase[] = ['dawn', 'day', 'golden', 'dusk', 'night'];
export const PHASE_LABEL: Record<Phase | 'auto', string> = { auto: 'Auto', dawn: 'Dawn', day: 'Day', golden: 'Sunset', dusk: 'Dusk', night: 'Night' };

export function phaseAt(date: Date): Phase {
  const h = date.getHours() + date.getMinutes() / 60;
  if (h >= 5 && h < 7.5) return 'dawn';
  if (h >= 7.5 && h < 17) return 'day';
  if (h >= 17 && h < 19) return 'golden';
  if (h >= 19 && h < 21) return 'dusk';
  return 'night';
}
/** The phase for the device's local time, re-checked every minute. */
export function usePhase(override?: Phase | null): Phase {
  const [now, setNow] = useState(() => phaseAt(new Date()));
  useEffect(() => {
    const t = setInterval(() => setNow(phaseAt(new Date())), 60_000);
    return () => clearInterval(t);
  }, []);
  return override ?? now;
}

/**
 * How each phase lights the island. Rather than a coloured wash laid over the picture, the island's
 * own colours are graded (./lighting draws the ground and every object through a colour matrix), so
 * shadows stay deep, lights stay bright and nothing looks fogged:
 * - sat: how much colour is left (eyes see less colour in low light);
 * - tint: the ambient light, multiplied into every pixel (red, green, blue);
 * - lift: a little colour added to the darkest pixels, so night shadows go navy rather than black;
 * - sea: extra depth on the open water only, so the sea darkens more than the island;
 * - sky: a soft gradient from the top of the screen, like a sky going dark;
 * - key: the sun or moon as a directional light on every object, following its shape (./lighting);
 * - lights: how strongly lamps, windows and fires glow.
 */
type RGB = [number, number, number];
export interface Grade {
  sat: number;
  tint: RGB;
  lift: RGB;
  sea: RGB;
  sky: [string, number] | null;
  lights: number;
  sun: [string, number] | null;
  key: { dir: RGB; colour: RGB; strength: number } | null;
}
export const GRADE: Record<Phase, Grade> = {
  dawn: {
    sat: 0.9, tint: [0.96, 0.88, 0.9], lift: [0.03, 0.015, 0.035], sea: [0.9, 0.86, 0.94], sky: ['#4A3A66', 0.22],
    lights: 0.25, sun: ['#FFD9B8', 0.3], key: { dir: [-0.85, -0.2, 0.5], colour: [1, 0.8, 0.68], strength: 0.18 },
  },
  day: { sat: 1, tint: [1, 1, 1], lift: [0, 0, 0], sea: [1, 1, 1], sky: null, lights: 0, sun: ['#FFF6D8', 0.28], key: null },
  golden: {
    sat: 1, tint: [1, 0.9, 0.8], lift: [0.03, 0.01, 0.005], sea: [0.92, 0.74, 0.8], sky: ['#5A3448', 0.16],
    lights: 0.35, sun: ['#FFC27A', 0.38], key: { dir: [0.85, -0.25, 0.45], colour: [1, 0.72, 0.42], strength: 0.24 },
  },
  dusk: {
    sat: 0.72, tint: [0.7, 0.68, 0.8], lift: [0.02, 0.02, 0.05], sea: [0.8, 0.82, 0.92], sky: ['#26244C', 0.32],
    lights: 0.75, sun: null, key: { dir: [-0.5, -0.7, 0.5], colour: [0.78, 0.72, 0.95], strength: 0.16 },
  },
  night: {
    sat: 0.55, tint: [0.46, 0.52, 0.7], lift: [0.015, 0.025, 0.06], sea: [0.7, 0.76, 0.9], sky: ['#0C1430', 0.42],
    lights: 1, sun: null, key: { dir: [-0.5, -0.75, 0.45], colour: [0.62, 0.72, 1], strength: 0.34 },
  },
};

/** How strongly lights glow at a phase (0 by day, 1 at night). */
export const lightStrength = (phase: Phase) => GRADE[phase].lights;

/** A grade as a 4x5 colour matrix (row-major, offsets 0..1): saturation, then tint, then lift. */
export function gradeMatrix(g: Grade): number[] {
  const lr = 0.2126, lg = 0.7152, lb = 0.0722, s = g.sat;
  const sm = [
    [lr * (1 - s) + s, lg * (1 - s), lb * (1 - s)],
    [lr * (1 - s), lg * (1 - s) + s, lb * (1 - s)],
    [lr * (1 - s), lg * (1 - s), lb * (1 - s) + s],
  ];
  return [0, 1, 2].flatMap((r) => [sm[r][0] * g.tint[r], sm[r][1] * g.tint[r], sm[r][2] * g.tint[r], 0, g.lift[r]]).concat([0, 0, 0, 1, 0]);
}

/** The open sea colour (./IslandView SEA). */
const SEA_HEX = '#0DAFED';
/** How long a change of phase takes to fade in. */
const FADE_MS = 1800;

/** The animated grade an island is drawn with: eased from one phase to the next. */
export interface GradeAnim {
  /** The colour matrix for the island's ground and objects. */
  matrix: SharedValue<number[]>;
  /** The sea tint, multiplied over the open water after the matrix ('rgb(...)'). */
  seaTint: SharedValue<string>;
  /** How strongly lamps, windows and fires glow (0 by day, 1 at night). */
  glow: SharedValue<number>;
  /** How strong the sun or moon's light on objects is. */
  keyAmt: SharedValue<number>;
  /** False in plain daylight once any fade is over: the island is then drawn as it is. */
  active: boolean;
}

export function useGradeAnim(phase: Phase): GradeAnim {
  const target = useMemo(() => [...gradeMatrix(GRADE[phase]), ...GRADE[phase].sea, GRADE[phase].lights, GRADE[phase].key?.strength ?? 0], [phase]);
  const from = useSharedValue(target), to = useSharedValue(target), p = useSharedValue(1);
  const [active, setActive] = useState(phase !== 'day');
  const [shown, setShown] = useState(phase);
  if (shown !== phase) {
    setShown(phase);
    if (phase !== 'day') setActive(true);
  }
  const off = useCallback(() => setActive(false), []);
  useEffect(() => {
    const f = from.get(), t = to.get(), k = p.get();
    if (t.every((v, i) => v === target[i])) return;
    // Start from wherever the last fade had got to.
    from.set(f.map((v, i) => v + (t[i] - v) * k));
    to.set(target);
    p.set(0);
    const toDay = phase === 'day';
    p.set(withTiming(1, { duration: FADE_MS, easing: Easing.inOut(Easing.quad) }, (ok) => { if (ok && toDay) scheduleOnRN(off); }));
  }, [target, phase, from, to, p, off]);
  const mix = useDerivedValue(() => {
    const f = from.get(), t = to.get(), k = p.get();
    return f.map((v, i) => v + (t[i] - v) * k);
  });
  const matrix = useDerivedValue(() => mix.get().slice(0, 20));
  const seaTint = useDerivedValue(() => {
    const v = mix.get();
    return `rgb(${Math.round(v[20] * 255)},${Math.round(v[21] * 255)},${Math.round(v[22] * 255)})`;
  });
  const glow = useDerivedValue(() => mix.get()[23]);
  const keyAmt = useDerivedValue(() => mix.get()[24]);
  return { matrix, seaTint, glow, keyAmt, active };
}

/**
 * Cross-fades between phases: renders `children` for the current phase and, while it fades out, the
 * previous one. Each copy gets a 0..1 shared value to scale its own opacity with, so views that blend
 * (web) can fade without a wrapper, which would cut them off from what is under them.
 */
export function PhaseFade({ phase, children }: { phase: Phase; children: (p: Phase, fade: SharedValue<number>) => ReactNode }) {
  const [layers, setLayers] = useState<{ phase: Phase; id: number; leaving: boolean }[]>([{ phase, id: 0, leaving: false }]);
  const [shown, setShown] = useState(phase);
  if (shown !== phase) {
    // A new phase: the current copies start fading out and a new one fades in on top.
    setShown(phase);
    setLayers((ls) => [...ls.filter((l) => !l.leaving).map((l) => ({ ...l, leaving: true })), { phase, id: (ls.at(-1)?.id ?? 0) + 1, leaving: false }]);
  }
  const done = useCallback((id: number) => setLayers((ls) => ls.filter((l) => l.id !== id)), []);
  return <>{layers.map((l) => <FadeCopy key={l.id} id={l.id} first={l.id === 0} leaving={l.leaving} onGone={done}>{(fade) => children(l.phase, fade)}</FadeCopy>)}</>;
}
function FadeCopy({ id, first, leaving, onGone, children }: { id: number; first: boolean; leaving: boolean; onGone(id: number): void; children: (fade: SharedValue<number>) => ReactNode }) {
  const fade = useSharedValue(first ? 1 : 0);
  useEffect(() => {
    const ease = Easing.inOut(Easing.quad);
    if (leaving) fade.set(withTiming(0, { duration: FADE_MS, easing: ease }, (ok) => { if (ok) scheduleOnRN(onGone, id); }));
    else fade.set(withTiming(1, { duration: FADE_MS, easing: ease }));
  }, [fade, leaving, id, onGone]);
  return <>{children(fade)}</>;
}

/** A full-size layer that blends with what is under it, faded by `fade` times `opacity`. */
function Blend({ mode, fade, opacity = 1, colour, children }: { mode: string; fade: SharedValue<number>; opacity?: number; colour?: string; children?: ReactNode }) {
  const style = useAnimatedStyle(() => ({ opacity: fade.get() * opacity }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, colour ? { backgroundColor: colour } : null, blend(mode), style]}>{children}</Animated.View>;
}

const hex = (c: RGB) => `#${c.map((v) => Math.round(Math.min(1, v) * 255).toString(16).padStart(2, '0')).join('')}`;

/**
 * The web build's grade (no Skia there; browsers do blend modes): less colour, then the tint.
 * iOS draws views with blend modes as if they were plain, so phones use the colour matrix instead.
 */
function Ambient({ g, fade }: { g: Grade; fade: SharedValue<number> }) {
  return (
    <>
      {g.sat < 1 ? <Blend mode="saturation" colour="#808080" opacity={1 - g.sat} fade={fade} /> : null}
      {g.tint.some((v) => v < 1) ? <Blend mode="multiply" colour={hex(g.tint)} fade={fade} /> : null}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Small helpers

const hash = (x: number, y: number, k: number) => {
  let h = (x * 374761393 + y * 668265263 + k * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const blend = (mode: string) => ({ mixBlendMode: mode }) as unknown as ViewStyle;

/** Loops opacity 0 -> peak -> 0 with a pause, starting after `delay` ms. */
function useBlink(period: number, delay: number, peak = 1, stepped = false) {
  const v = useSharedValue(0);
  useEffect(() => {
    const ease = stepped ? Easing.steps(3) : Easing.inOut(Easing.quad);
    v.value = withDelay(delay, withRepeat(withSequence(
      withTiming(peak, { duration: period * 0.25, easing: ease }),
      withTiming(0, { duration: period * 0.25, easing: ease }),
      withTiming(0, { duration: period * 0.5 }),
    ), -1));
  }, [v, period, delay, peak, stepped]);
  return useAnimatedStyle(() => ({ opacity: v.value }));
}

// ---------------------------------------------------------------------------------------------
// Island effects

export interface FxObject { art: string; kind: string; ref: string; x: number; y: number; footprint: number }

export const LIGHT_ART = /lamp|lantern|campfire|firefly|torch|jack_o|crystal|glow_mushroom|obelisk|fountain|candelabra|string_lights|neon|lighthouse|cauldron|rune_stone/;
const THEME_PARTICLE: Record<string, 'petal' | 'dust' | 'spark' | 'leaf' | 'ember'> = {
  japan: 'petal', cozy: 'leaf', western: 'dust', postapoc: 'dust', military: 'dust',
  fantasy: 'spark', scifi: 'spark', space: 'spark', horror: 'ember', sports: 'leaf',
};

type Proj = (u: number, v: number) => { left: number; top: number };
const MARGIN = 2; // cells of beach and sea round the island (./iso)

/**
 * The island's effects, layered in the isometric picture's own coordinates (toScreen maps cell
 * coordinates to points). `under` goes between the ground and the objects (water glints and grass); `over` (fireflies and drifting particles) goes above the screen-wide grade, so it glows.
 */
export function IslandFX({ layer, N, size, k, objects, origin, phase, seed, toScreen, width, height, dim = 1 }: {
  layer: 'under' | 'over';
  /** How visible the water glints and grass are (lower after dark). */
  dim?: number;
  N: number; size: number; k: number;
  objects: FxObject[]; origin: { x0: number; y0: number }; phase: Phase; seed: number;
  toScreen: Proj; width: number; height: number;
}) {
  // Effects are drawn in art pixels, but never smaller than a screen pixel and a half, so they still
  // read when the whole island is zoomed out below one art pixel per point.
  const unit = Math.max(k * 2, 1.5);
  const tile = 64 * k; // a cell's diamond width in points
  if (layer === 'under') {
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height, opacity: dim }]}>
        <WaterSparkles N={N} size={size} unit={unit} seed={seed} toScreen={toScreen} />
        <GrassBlades size={size} unit={unit} seed={seed} objects={objects} origin={origin} toScreen={toScreen} />
      </View>
    );
  }
  // Phones light the island with Skia (./lighting); the web build has soft pools of light instead.
  const lights = Platform.OS === 'web' ? objects.filter((o) => o.kind === 'landmark' || LIGHT_ART.test(o.art)) : [];
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      <PhaseFade phase={phase}>
        {(p, fade) => (
          <Fragment key={p}>
            {GRADE[p].lights > 0 && lights.length ? <LightPools objects={lights} origin={origin} tile={tile} strength={GRADE[p].lights} toScreen={toScreen} fade={fade} /> : null}
            <FadeView fade={fade}><Particles phase={p} objects={objects} origin={origin} size={size} tile={tile} unit={unit} seed={seed} toScreen={toScreen} /></FadeView>
          </Fragment>
        )}
      </PhaseFade>
    </View>
  );
}

/** Plain (non-blending) content faded with a phase. */
function FadeView({ fade, children }: { fade: SharedValue<number>; children: ReactNode }) {
  const style = useAnimatedStyle(() => ({ opacity: fade.get() }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
}

/**
 * The time-of-day grade for the whole screen round a zoomable island. `under` is the open sea
 * beyond the island picture, graded exactly as the picture grades its own sea, so the edge never
 * shows. `over` goes above the whole island: the sky gradient and the sunlight, fixed to the screen
 * rather than the picture (and on the web, where there is no colour matrix, the ambient grade).
 */
export function ScreenGrade({ layer, phase, grade, width, height }: { layer: 'under' | 'over'; phase: Phase; grade?: GradeAnim; width: number; height: number }) {
  if (layer === 'under') return grade?.active && canGrade ? <SeaBeyond grade={grade} width={width} height={height} /> : null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <PhaseFade phase={phase}>
        {(p, fade) => {
          const g = GRADE[p];
          return (
            <Fragment key={p}>
              {Platform.OS === 'web' ? <Ambient g={g} fade={fade} /> : null}
              {g.sky ? <Sky w={width} h={height} colour={g.sky[0]} strength={g.sky[1]} fade={fade} /> : null}
              {g.sun ? <SunLight w={width} h={height} colour={g.sun[0]} strength={g.sun[1]} fade={fade} /> : null}
            </Fragment>
          );
        }}
      </PhaseFade>
    </View>
  );
}
/** The open sea beyond the island picture, through the same Skia steps as the picture's own sea. */
function SeaBeyond({ grade, width, height }: { grade: GradeAnim; width: number; height: number }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Canvas style={{ width, height }}>
        <Group layer={<Paint><ColorMatrix matrix={grade.matrix} /></Paint>}>
          <SkRect x={0} y={0} width={width} height={height} color={SEA_HEX} />
        </Group>
        <SkRect x={0} y={0} width={width} height={height} color={grade.seaTint} blendMode="multiply" />
      </Canvas>
    </View>
  );
}

/** The sky going dark: a soft gradient from the top of the screen, gone by the middle. */
function Sky({ w, h, colour, strength, fade }: { w: number; h: number; colour: string; strength: number; fade: SharedValue<number> }) {
  return (
    <FadeView fade={fade}>
      <Svg width={w} height={h}>
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colour} stopOpacity={strength} />
            <Stop offset="0.3" stopColor={colour} stopOpacity={strength * 0.45} />
            <Stop offset="0.65" stopColor={colour} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={w} height={h} fill="url(#sky)" />
      </Svg>
    </FadeView>
  );
}

/** Soft sunlight from the top left and a gentle shade toward the bottom right. */
function SunLight({ w, h, colour, strength, fade }: { w: number; h: number; colour: string; strength: number; fade: SharedValue<number> }) {
  return (
    <Blend mode="soft-light" fade={fade}>
      <Svg width={w} height={h}>
        <Defs>
          <RadialGradient id="sun" cx="15%" cy="10%" r="95%">
            <Stop offset="0" stopColor={colour} stopOpacity={strength} />
            <Stop offset="0.55" stopColor={colour} stopOpacity={0} />
            <Stop offset="1" stopColor="#1F1724" stopOpacity={strength * 0.9} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={w} height={h} fill="url(#sun)" />
      </Svg>
    </Blend>
  );
}

/** Warm pools of light round lamps, fires, crystals and lit landmark windows. */
function LightPools({ objects, origin, tile, strength, toScreen, fade }: { objects: FxObject[]; origin: { x0: number; y0: number }; tile: number; strength: number; toScreen: Proj; fade: SharedValue<number> }) {
  return (
    <>
      {objects.map((o, i) => {
        const big = o.kind === 'landmark', r = tile * (big ? 1.3 : 0.8);
        const c = toScreen(o.x - origin.x0 + MARGIN + o.footprint / 2, o.y - origin.y0 + MARGIN + o.footprint / 2);
        const cool = /crystal|obelisk|glow_mushroom/.test(o.art);
        return <Pool key={i} cx={c.left} cy={c.top - tile * (big ? 0.35 : 0.2)} r={r} colour={cool ? '#A8D8EE' : '#FFC27A'} strength={strength * (big ? 0.45 : 0.6)} delay={i * 370} fade={fade} />;
      })}
    </>
  );
}
function Pool({ cx, cy, r, colour, strength, delay, fade }: { cx: number; cy: number; r: number; colour: string; strength: number; delay: number; fade: SharedValue<number> }) {
  // A slow flicker, like a flame or a lamp.
  const v = useSharedValue(1);
  useEffect(() => {
    v.value = withDelay(delay, withRepeat(withSequence(withTiming(0.82, { duration: 900 }), withTiming(1, { duration: 1300 })), -1, true));
  }, [v, delay]);
  const style = useAnimatedStyle(() => ({ opacity: v.value * fade.get() }));
  const id = `pool${Math.round(cx)}_${Math.round(cy)}`;
  return (
    <Animated.View style={[{ position: 'absolute', left: cx - r, top: cy - r * 0.6, width: r * 2, height: r * 1.2 }, blend('screen'), style]}>
      <Svg width={r * 2} height={r * 1.2}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={colour} stopOpacity={strength} />
            <Stop offset="0.3" stopColor={colour} stopOpacity={strength * 0.6} />
            <Stop offset="0.65" stopColor={colour} stopOpacity={strength * 0.2} />
            <Stop offset="1" stopColor={colour} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={r} cy={r * 0.6} rx={r} ry={r * 0.6} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

/** Glints and little wave crests on the open sea round the island. */
function WaterSparkles({ N, size, unit, seed, toScreen }: { N: number; size: number; unit: number; seed: number; toScreen: Proj }) {
  const glints = useMemo(() => {
    const out: Array<{ u: number; v: number; w: number; d: number; p: number }> = [];
    for (let i = 0; out.length < Math.round(N * 2.5) && i < 800; i++) {
      const u = -2 + hash(i, seed, 1) * (N + 4), v = -2 + hash(i, seed, 2) * (N + 4);
      const x = u - MARGIN, y = v - MARGIN;
      if (x > -2.2 && x < size + 1.2 && y > -2.2 && y < size + 1.2) continue; // beach and island
      out.push({ u, v, w: hash(i, seed, 3) < 0.5 ? 1 : 3, d: hash(i, seed, 4) * 4000, p: 2200 + hash(i, seed, 5) * 2600 });
    }
    return out;
  }, [N, size, seed]);
  return <>{glints.map((g, i) => { const p = toScreen(g.u, g.v); return <Glint key={i} left={p.left} top={p.top} w={g.w * unit} h={unit} delay={g.d} period={g.p} />; })}</>;
}
function Glint({ left, top, w, h, delay, period }: { left: number; top: number; w: number; h: number; delay: number; period: number }) {
  const style = useBlink(period, delay, 0.85, true);
  return <Animated.View style={[{ position: 'absolute', left, top, width: Math.max(1, w), height: Math.max(1, h), backgroundColor: '#E8FBFF' }, style]} />;
}

/** Grass blades that lean back and forth, two frames, each on its own beat. */
const BLADE_A = ['.l.', '.l.', 'dl.'];
const BLADE_B = ['l..', '.l.', '.ld'];
function GrassBlades({ size, unit, seed, objects, origin, toScreen }: { size: number; unit: number; seed: number; objects: FxObject[]; origin: { x0: number; y0: number }; toScreen: Proj }) {
  const blades = useMemo(() => {
    const taken = new Set<string>();
    for (const o of objects) for (let dy = -1; dy <= o.footprint; dy++) for (let dx = -1; dx <= o.footprint; dx++) taken.add(`${o.x - origin.x0 + dx},${o.y - origin.y0 + dy}`);
    const out: Array<{ u: number; v: number; d: number }> = [];
    for (let ty = 1; ty < size - 1; ty++) for (let tx = 1; tx < size - 1; tx++) {
      if (taken.has(`${tx},${ty}`) || hash(tx + origin.x0, ty + origin.y0, seed + 9) > 0.3) continue;
      out.push({ u: MARGIN + tx + 0.25 + hash(tx, ty, 11) * 0.5, v: MARGIN + ty + 0.25 + hash(tx, ty, 12) * 0.5, d: hash(tx, ty, 13) * 1200 });
    }
    return out;
  }, [size, seed, objects, origin]);
  return <>{blades.map((b, i) => { const p = toScreen(b.u, b.v); return <Blade key={i} left={p.left} top={p.top - 3 * unit} k={unit} delay={b.d} />; })}</>;
}
function Blade({ left, top, k, delay }: { left: number; top: number; k: number; delay: number }) {
  const v = useSharedValue(0);
  useEffect(() => {
    v.value = withDelay(delay, withRepeat(withTiming(1, { duration: 1400, easing: Easing.steps(2) }), -1, true));
  }, [v, delay]);
  const a = useAnimatedStyle(() => ({ opacity: v.value < 0.5 ? 1 : 0 }));
  const b = useAnimatedStyle(() => ({ opacity: v.value < 0.5 ? 0 : 1 }));
  return (
    <View style={{ position: 'absolute', left, top, width: 3 * k, height: 3 * k }}>
      <Animated.View style={[StyleSheet.absoluteFill, a]}><Stamp rows={BLADE_A} k={k} /></Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, b]}><Stamp rows={BLADE_B} k={k} /></Animated.View>
    </View>
  );
}
const STAMP_COLOURS: Record<string, string> = { l: '#A9D46B', d: '#2F5E3A' };
function Stamp({ rows, k }: { rows: string[]; k: number }) {
  return (
    <>
      {rows.flatMap((row, y) => [...row].map((ch, x) => (STAMP_COLOURS[ch]
        ? <View key={`${x},${y}`} style={{ position: 'absolute', left: x * k, top: y * k, width: k + 0.5, height: k + 0.5, backgroundColor: STAMP_COLOURS[ch] }} />
        : null)))}
    </>
  );
}

/** Drifting particles: fireflies at night, theme particles round landmarks by day. */
function Particles({ phase, objects, origin, size, tile, unit, seed, toScreen }: { phase: Phase; objects: FxObject[]; origin: { x0: number; y0: number }; size: number; tile: number; unit: number; seed: number; toScreen: Proj }) {
  const list = useMemo(() => {
    const out: Array<{ kind: 'firefly' | 'petal' | 'dust' | 'spark' | 'leaf' | 'ember'; u: number; v: number; d: number }> = [];
    if (phase === 'night' || phase === 'dusk') {
      const n = Math.round(size * (phase === 'night' ? 1.2 : 0.6));
      for (let i = 0; i < n; i++) out.push({ kind: 'firefly', u: MARGIN + hash(i, seed, 21) * size, v: MARGIN + hash(i, seed, 22) * size, d: hash(i, seed, 23) * 5000 });
    }
    for (const o of objects.filter((ob) => ob.kind === 'landmark')) {
      const kind = THEME_PARTICLE[o.ref];
      if (!kind || (kind === 'ember' && phase === 'day')) continue;
      for (let i = 0; i < 5; i++) out.push({ kind, u: o.x - origin.x0 + MARGIN - 0.5 + hash(i, o.x, 31) * 3, v: o.y - origin.y0 + MARGIN - 0.5 + hash(i, o.y, 32) * 3, d: hash(i, o.x + o.y, 33) * 6000 });
    }
    return out;
  }, [phase, objects, origin, size, seed]);
  return <>{list.map((p, i) => { const s = toScreen(p.u, p.v); return <Particle key={i} kind={p.kind} left={s.left} top={s.top - tile * 0.4} d={p.d} T={tile * 0.5} k={unit} />; })}</>;
}
const PARTICLE: Record<string, { colour: string; w: number; h: number; dx: number; dy: number; period: number; glow?: boolean }> = {
  firefly: { colour: '#E9F59A', w: 1, h: 1, dx: 0.5, dy: -0.4, period: 4200, glow: true },
  petal: { colour: '#F4AECF', w: 2, h: 1, dx: 1.4, dy: 1.2, period: 6000 },
  leaf: { colour: '#A9D46B', w: 2, h: 1, dx: 1.2, dy: 1.0, period: 6500 },
  dust: { colour: '#E8D2A6', w: 1, h: 1, dx: 1.6, dy: -0.2, period: 5000 },
  spark: { colour: '#FFF6CC', w: 1, h: 1, dx: 0.1, dy: -0.8, period: 3200, glow: true },
  ember: { colour: '#EC8460', w: 1, h: 1, dx: 0.2, dy: -1.0, period: 3600, glow: true },
};
function Particle({ kind, left, top, d, T, k }: { kind: string; left: number; top: number; d: number; T: number; k: number }) {
  const p = PARTICLE[kind];
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(d, withRepeat(withTiming(1, { duration: p.period, easing: Easing.linear }), -1));
  }, [t, d, p.period]);
  const style = useAnimatedStyle(() => {
    const s = t.value;
    // Fade in and out over the trip; drift with a little sideways wobble, snapped to effect pixels.
    const wobble = Math.sin(s * Math.PI * 4) * 0.25;
    const ox = Math.round(((p.dx * s + wobble) * T) / k) * k, oy = Math.round((p.dy * s * T) / k) * k;
    return { opacity: Math.sin(s * Math.PI), transform: [{ translateX: ox }, { translateY: oy }] };
  });
  const w = p.w * k, h = p.h * k;
  return (
    <Animated.View style={[{ position: 'absolute', left, top }, style]}>
      {p.glow ? <View style={{ position: 'absolute', left: -k, top: -k, width: w + 2 * k, height: h + 2 * k, backgroundColor: p.colour, opacity: 0.35 }} /> : null}
      <View style={{ width: w, height: h, backgroundColor: p.colour }} />
    </Animated.View>
  );
}

// ---------------------------------------------------------------------------------------------
// Gilded glow

/** A soft pulsing gold glow behind a gilded item, with pixel sparkles that twinkle round it. */
export function GildedGlow({ size, children }: { size: number; children: React.ReactNode }) {
  const pulse = useSharedValue(0.55);
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [pulse]);
  const glow = useAnimatedStyle(() => ({ opacity: pulse.value }));
  const r = size * 0.75;
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: size / 2 - r, top: size / 2 - r, width: r * 2, height: r * 2 }, glow]}>
        <Svg width={r * 2} height={r * 2}>
          <Defs>
            <RadialGradient id="gild" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#FBE48A" stopOpacity={0.75} />
              <Stop offset="0.5" stopColor="#F0C64A" stopOpacity={0.3} />
              <Stop offset="1" stopColor="#F0C64A" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={r} cy={r} r={r} fill="url(#gild)" />
        </Svg>
      </Animated.View>
      {children}
      {[[0.12, 0.18, 0], [0.82, 0.3, 700], [0.7, 0.85, 1400], [0.2, 0.75, 2100]].map(([x, y, d], i) => (
        <Sparkle key={i} left={x * size} top={y * size} unit={Math.max(2, Math.round(size / 24))} delay={d} />
      ))}
    </View>
  );
}
function Sparkle({ left, top, unit, delay }: { left: number; top: number; unit: number; delay: number }) {
  const style = useBlink(2400, delay, 1, true);
  const c = '#FFF6CC';
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: left - unit * 1.5, top: top - unit * 1.5, width: unit * 3, height: unit * 3 }, style]}>
      <View style={{ position: 'absolute', left: unit, top: 0, width: unit, height: unit * 3, backgroundColor: c }} />
      <View style={{ position: 'absolute', left: 0, top: unit, width: unit * 3, height: unit, backgroundColor: c }} />
    </Animated.View>
  );
}
