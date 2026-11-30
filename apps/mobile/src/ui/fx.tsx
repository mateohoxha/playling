// Modern effects on top of the pixel art: time-of-day light on the island, animated water and grass,
// light pools at night, drifting particles, and a glow for gilded items.
// Everything here is decoration (pointerEvents="none") and deterministic per island, so a
// visit looks the same for everyone at the same hour.
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Defs, RadialGradient, Rect, Stop, Circle, Ellipse } from 'react-native-svg';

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

/** Colour grade per phase: a multiply wash, a soft-light warmth, and how strong lights glow. */
const GRADE: Record<Phase, { wash: string | null; warm: string | null; lights: number; sun: [string, number] | null }> = {
  dawn: { wash: 'rgba(220,160,200,0.2)', warm: 'rgba(255,160,150,0.3)', lights: 0.25, sun: ['#FFD9B8', 0.35] },
  day: { wash: null, warm: 'rgba(255,240,200,0.10)', lights: 0, sun: ['#FFF6D8', 0.28] },
  golden: { wash: 'rgba(255,150,80,0.16)', warm: 'rgba(255,130,60,0.2)', lights: 0.35, sun: ['#FFC27A', 0.4] },
  dusk: { wash: 'rgba(140,105,185,0.38)', warm: 'rgba(200,120,180,0.15)', lights: 0.75, sun: null },
  night: { wash: 'rgba(60,72,150,0.5)', warm: 'rgba(90,110,200,0.18)', lights: 1, sun: null },
};

/** How strongly lights glow at a phase (0 by day, 1 at night). */
export const lightStrength = (phase: Phase) => GRADE[phase].lights;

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

export const LIGHT_ART = /lamp|lantern|campfire|firefly|torch|jack_o|crystal|glow_mushroom|obelisk|fountain/;
const THEME_PARTICLE: Record<string, 'petal' | 'dust' | 'spark' | 'leaf' | 'ember'> = {
  japan: 'petal', cozy: 'leaf', western: 'dust', postapoc: 'dust', military: 'dust',
  fantasy: 'spark', scifi: 'spark', space: 'spark', horror: 'ember', sports: 'leaf',
};

type Proj = (u: number, v: number) => { left: number; top: number };
const MARGIN = 2; // cells of beach and sea round the island (./iso)

/**
 * The island's effects, layered in the isometric picture's own coordinates (toScreen maps cell
 * coordinates to points). `under` goes between the ground and the objects (water and grass); the
 * rest goes on top.
 */
export function IslandFX({ layer, N, size, k, objects, origin, phase, seed, toScreen, width, height, sun = true }: {
  layer: 'under' | 'over';
  /** Draw the sunlight gradient here (off when the screen draws it over everything, see ScreenGrade). */
  sun?: boolean;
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
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
        <WaterSparkles N={N} size={size} unit={unit} seed={seed} toScreen={toScreen} />
        <GrassBlades size={size} unit={unit} seed={seed} objects={objects} origin={origin} toScreen={toScreen} />
      </View>
    );
  }
  const g = GRADE[phase];
  const lights = objects.filter((o) => o.kind === 'landmark' || LIGHT_ART.test(o.art));
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      {g.wash ? <View style={[StyleSheet.absoluteFill, { backgroundColor: g.wash }, blend('multiply')]} /> : null}
      {g.warm ? <View style={[StyleSheet.absoluteFill, { backgroundColor: g.warm }, blend('soft-light')]} /> : null}
      {sun && g.sun ? <SunLight w={width} h={height} colour={g.sun[0]} strength={g.sun[1]} /> : null}
      {g.lights > 0 ? <LightPools objects={lights} origin={origin} tile={tile} strength={g.lights} toScreen={toScreen} /> : null}
      <Particles phase={phase} objects={objects} origin={origin} size={size} tile={tile} unit={unit} seed={seed} toScreen={toScreen} />
    </View>
  );
}

/**
 * The time-of-day grade for the whole screen round a zoomable island: `under` tints the open sea
 * behind the island picture exactly as the picture tints its own sea, so the edge never shows;
 * `over` is the sunlight gradient, fixed to the screen rather than the picture.
 */
export function ScreenGrade({ layer, phase, width, height }: { layer: 'under' | 'over'; phase: Phase; width: number; height: number }) {
  const g = GRADE[phase];
  if (layer === 'over') return g.sun ? <View pointerEvents="none" style={StyleSheet.absoluteFill}><SunLight w={width} h={height} colour={g.sun[0]} strength={g.sun[1]} /></View> : null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {g.wash ? <View style={[StyleSheet.absoluteFill, { backgroundColor: g.wash }, blend('multiply')]} /> : null}
      {g.warm ? <View style={[StyleSheet.absoluteFill, { backgroundColor: g.warm }, blend('soft-light')]} /> : null}
    </View>
  );
}

/** Soft sunlight from the top left and a gentle shade toward the bottom right. */
function SunLight({ w, h, colour, strength }: { w: number; h: number; colour: string; strength: number }) {
  return (
    <Svg width={w} height={h} style={[StyleSheet.absoluteFill, blend('soft-light')]}>
      <Defs>
        <RadialGradient id="sun" cx="15%" cy="10%" r="95%">
          <Stop offset="0" stopColor={colour} stopOpacity={strength} />
          <Stop offset="0.55" stopColor={colour} stopOpacity={0} />
          <Stop offset="1" stopColor="#1F1724" stopOpacity={strength * 0.9} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={w} height={h} fill="url(#sun)" />
    </Svg>
  );
}

/** Warm pools of light round lamps, fires, crystals and lit landmark windows. */
function LightPools({ objects, origin, tile, strength, toScreen }: { objects: FxObject[]; origin: { x0: number; y0: number }; tile: number; strength: number; toScreen: Proj }) {
  return (
    <>
      {objects.map((o, i) => {
        const big = o.kind === 'landmark', r = tile * (big ? 1.3 : 0.8);
        const c = toScreen(o.x - origin.x0 + MARGIN + o.footprint / 2, o.y - origin.y0 + MARGIN + o.footprint / 2);
        const cool = /crystal|obelisk|glow_mushroom/.test(o.art);
        return <Pool key={i} cx={c.left} cy={c.top - tile * (big ? 0.35 : 0.2)} r={r} colour={cool ? '#9AD3EE' : '#FFC86B'} strength={strength * (big ? 0.7 : 0.9)} delay={i * 370} />;
      })}
    </>
  );
}
function Pool({ cx, cy, r, colour, strength, delay }: { cx: number; cy: number; r: number; colour: string; strength: number; delay: number }) {
  // A slow flicker, like a flame or a lamp.
  const v = useSharedValue(1);
  useEffect(() => {
    v.value = withDelay(delay, withRepeat(withSequence(withTiming(0.82, { duration: 900 }), withTiming(1, { duration: 1300 })), -1, true));
  }, [v, delay]);
  const style = useAnimatedStyle(() => ({ opacity: v.value }));
  const id = `pool${Math.round(cx)}_${Math.round(cy)}`;
  return (
    <Animated.View style={[{ position: 'absolute', left: cx - r, top: cy - r * 0.6, width: r * 2, height: r * 1.2 }, blend('screen'), style]}>
      <Svg width={r * 2} height={r * 1.2}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={colour} stopOpacity={strength} />
            <Stop offset="0.45" stopColor={colour} stopOpacity={strength * 0.45} />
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
