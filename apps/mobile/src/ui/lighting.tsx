// Real-time lighting for the island's objects: the sun or moon on every object, and after sunset
// lamps, fires, crystals and lit windows lighting the buildings and decorations round them, following
// each sprite's shape (normal maps from tools/normal-maps.mjs), with windows and flames glowing
// (emissive maps from tools/emissive-maps.mjs). Drawn with Skia as light added on top of the graded scene.
// Native only: the web build keeps the soft light pools from ./fx.
import { Blur, Canvas, ColorMatrix, FilterMode, Group, Image, ImageShader, MipmapMode, Paint, Path, Rect, Shader, Skia } from '@shopify/react-native-skia';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';
import { Platform, StyleSheet, View } from 'react-native';
import { useSkImage } from '../lib/preload';

const MAX_LIGHTS = 8;
const sksl = `
uniform shader albedo;
uniform shader normals;
uniform float count;
uniform float4 lights[${MAX_LIGHTS}];  // x, y, radius, strength (points)
uniform float3 colours[${MAX_LIGHTS}];
uniform float3 keyDir;     // the sun or moon: direction toward it (unit, z toward the viewer)
uniform float3 keyColour;  // its colour times its strength

half4 main(float2 xy) {
  half4 a = albedo.eval(xy);
  if (a.a < 0.9) return half4(0);
  half3 n = normals.eval(xy).rgb * 2.0 - 1.0;
  n.y = -n.y; // green points up in the map, y points down on screen
  // The sun or moon catches the faces turned toward it, so every object keeps its shape after dark.
  float k = max(dot(float3(n), keyDir), 0.0);
  float3 sum = keyColour * k * k;
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (float(i) >= count) break;
    float2 d = lights[i].xy - xy;
    float att = clamp(1.0 - length(d) / lights[i].z, 0.0, 1.0);
    float3 L = normalize(float3(d, lights[i].z * 0.25));
    sum += colours[i] * max(dot(float3(n), L), 0.0) * att * att * lights[i].w;
  }
  return half4(a.rgb * half3(sum), 0.0);
}`;
const effect = Platform.OS === 'web' ? null : Skia.RuntimeEffect.Make(sksl);

// Lit windows, lamp glass and flames (tools/emissive-maps.mjs), added on top of the graded scene.
// Drawn with blend mode plus; alpha follows the light so it also shows over empty canvas.
const glowSksl = `
uniform shader image;
uniform float strength;
half4 main(float2 xy) {
  half4 c = image.eval(xy);
  half3 l = c.rgb * half(strength);
  return half4(l, max(l.r, max(l.g, l.b)));
}`;
const glowEffect = Platform.OS === 'web' ? null : Skia.RuntimeEffect.Make(glowSksl);

// A soft pool of light on the ground round a lamp or a lit building, added like the rest.
const poolSksl = `
uniform float2 centre;
uniform float2 radius;
uniform float3 colour;
half4 main(float2 xy) {
  float t = clamp(1.0 - length((xy - centre) / radius), 0.0, 1.0);
  return half4(half3(colour * t * t), 0.0);
}`;
const poolEffect = Platform.OS === 'web' ? null : Skia.RuntimeEffect.Make(poolSksl);

export interface Light { x: number; y: number; radius: number; strength: number; colour: [number, number, number] }
export interface Pool { x: number; y: number; r: number; colour: [number, number, number] }
export interface KeyLight { dir: [number, number, number]; colour: [number, number, number]; strength: number }

const sampling = { filter: FilterMode.Nearest, mipmap: MipmapMode.None };

// Light is added inside the same canvas as the graded scene: iOS shows a canvas with its alpha, so
// light drawn in a canvas of its own (alpha 0, to add rather than cover) would not show at all.

function LitOne({ s, uniforms }: { s: SceneSprite & { normal: number }; uniforms: SharedValue<Record<string, unknown>> }) {
  // Shared cache: every copy of the island (one is laid out after each zoom) reuses the decoded images.
  const albedo = useSkImage(s.src), normal = useSkImage(s.normal);
  if (!albedo || !normal || !effect) return null;
  const rect = { x: s.x, y: s.y, width: s.w, height: s.h };
  return (
    <Rect x={s.x} y={s.y} width={s.w} height={s.h} blendMode="plus">
      <Shader source={effect} uniforms={uniforms as never}>
        <ImageShader image={albedo} fit="fill" rect={rect} sampling={sampling} />
        <ImageShader image={normal} fit="fill" rect={rect} sampling={sampling} />
      </Shader>
    </Rect>
  );
}

/** A sprite's own lights (lit windows, lamp glass, flames): the pixels themselves and a soft halo. */
function GlowOne({ s, glow, halo }: { s: SceneSprite & { emissive: number }; glow: SharedValue<number>; halo: number }) {
  const img = useSkImage(s.emissive);
  const haloU = useDerivedValue(() => ({ strength: glow.get() * 2.2 }));
  const coreU = useDerivedValue(() => ({ strength: glow.get() * 0.7 }));
  if (!img || !glowEffect) return null;
  const rect = { x: s.x, y: s.y, width: s.w, height: s.h };
  const pad = halo * 3, area = { x: s.x - pad, y: s.y - pad, width: s.w + pad * 2, height: s.h + pad * 2 };
  return (
    <>
      <Group layer={<Paint blendMode="plus"><Blur blur={halo} /></Paint>}>
        <Rect {...area}>
          <Shader source={glowEffect} uniforms={haloU as never}>
            <ImageShader image={img} fit="fill" rect={rect} sampling={sampling} tx="decal" ty="decal" />
          </Shader>
        </Rect>
      </Group>
      <Rect {...rect} blendMode="plus">
        <Shader source={glowEffect} uniforms={coreU as never}>
          <ImageShader image={img} fit="fill" rect={rect} sampling={sampling} />
        </Shader>
      </Rect>
    </>
  );
}

function PoolOne({ p, glow }: { p: Pool; glow: SharedValue<number> }) {
  const u = useDerivedValue(() => ({ centre: [p.x, p.y], radius: [p.r, p.r * 0.55], colour: p.colour.map((c) => c * glow.get()) }));
  if (!poolEffect) return null;
  return (
    <Rect x={p.x - p.r} y={p.y - p.r * 0.55} width={p.r * 2} height={p.r * 1.1} blendMode="plus">
      <Shader source={poolEffect} uniforms={u as never} />
    </Rect>
  );
}

// ---------------------------------------------------------------------------------------------
// The graded island

export interface SceneSprite { key: string; src: number; normal?: number; emissive?: number; x: number; y: number; w: number; h: number; opacity: number }

/** Skia can grade the island on this platform (not on the web). */
export const canGrade = Platform.OS !== 'web';

function SceneOne({ s }: { s: SceneSprite }) {
  const img = useSkImage(s.src);
  if (!img) return null;
  return <Image image={img} x={s.x} y={s.y} width={s.w} height={s.h} fit="fill" sampling={sampling} opacity={s.opacity} />;
}
function Ground({ uri, width, height }: { uri: string; width: number; height: number }) {
  const img = useSkImage(uri);
  if (!img) return null;
  return <Image image={img} x={0} y={0} width={width} height={height} fit="fill" sampling={sampling} />;
}

/** The lights on an island at full strength; the grade's glow and key amounts scale them. */
export interface SceneLights { lights: Light[]; pools: Pool[]; key: KeyLight | null }

/**
 * The island drawn through a colour matrix (./fx GRADE): the time of day changes the ground's and
 * every object's own colours, rather than laying a tint over them. Then light is added: pools on
 * the ground round lamps, the sun or moon and nearby lamps on every object (following its shape),
 * and lit windows and flames glowing. Drawn on top of the plain views (which stay underneath for
 * touches, and show until the Skia images are ready). `ground` also draws the sea tint, multiplied
 * over `sea` (the open water round the island's diamond).
 */
export function GradedScene({ ground, sea, sprites, light, matrix, seaTint, glow, keyAmt, unit, width, height }: {
  ground?: string; sea?: string; sprites: SceneSprite[]; light: SceneLights;
  matrix: SharedValue<number[]>; seaTint: SharedValue<string>;
  /** How strongly lamps, windows and fires glow now (0..1, eased between phases). */
  glow: SharedValue<number>;
  /** How strong the sun or moon is now (eased between phases). */
  keyAmt: SharedValue<number>;
  /** Points per art pixel, for the halo's size. */
  unit: number;
  width: number; height: number;
}) {
  const seaPath = sea ? Skia.Path.MakeFromSVGString(sea) : null;
  const used = light.lights.slice(0, MAX_LIGHTS);
  const all = [...used, ...Array.from({ length: MAX_LIGHTS - used.length }, () => ({ x: 0, y: 0, radius: 1, strength: 0, colour: [0, 0, 0] as [number, number, number] }))];
  const kd = light.key?.dir ?? [0, 0, 1], kl = Math.hypot(kd[0], kd[1], kd[2]);
  const keyDir = kd.map((c) => c / kl), keyColour = light.key?.colour ?? [0, 0, 0];
  const pos = all.map((l) => [l.x, l.y, l.radius, l.strength]), colours = all.map((l) => l.colour);
  const uniforms = useDerivedValue(() => {
    const g = glow.get(), k = keyAmt.get();
    return { count: used.length, lights: pos.map((l) => [l[0], l[1], l[2], l[3] * g]), colours, keyDir, keyColour: keyColour.map((c) => c * k) };
  });
  const shaded = effect ? sprites.filter((s): s is SceneSprite & { normal: number } => s.normal !== undefined) : [];
  const glowing = sprites.filter((s): s is SceneSprite & { emissive: number } => s.emissive !== undefined);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      <Canvas style={{ width, height }}>
        {ground ? (
          <>
            <Group layer={<Paint><ColorMatrix matrix={matrix} /></Paint>}>
              <Ground uri={ground} width={width} height={height} />
            </Group>
            {seaPath ? <Path path={seaPath} color={seaTint} blendMode="multiply" fillType="evenOdd" /> : null}
            {light.pools.map((p, i) => <PoolOne key={i} p={p} glow={glow} />)}
          </>
        ) : null}
        {sprites.length ? (
          <Group layer={<Paint><ColorMatrix matrix={matrix} /></Paint>}>
            {sprites.map((s) => <SceneOne key={s.key} s={s} />)}
          </Group>
        ) : null}
        {shaded.map((s) => <LitOne key={`l${s.key}`} s={s} uniforms={uniforms as never} />)}
        {glowing.map((s) => <GlowOne key={`g${s.key}`} s={s} glow={glow} halo={unit * 3} />)}
      </Canvas>
    </View>
  );
}
