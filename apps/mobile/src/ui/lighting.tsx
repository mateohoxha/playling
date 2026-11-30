// Real-time lighting for the island's objects: after sunset, lamps, fires, crystals and lit windows
// light the buildings and decorations round them, following each sprite's shape (normal maps from
// tools/normal-maps.mjs). Drawn with Skia as light added on top of the darkened scene.
// Native only: the web build keeps the soft light pools from ./fx.
import { Canvas, FilterMode, Group, ImageShader, MipmapMode, Rect, Shader, Skia } from '@shopify/react-native-skia';
import { Platform, StyleSheet, View } from 'react-native';
import { useSkImage } from '../lib/preload';

const MAX_LIGHTS = 8;
const sksl = `
uniform shader albedo;
uniform shader normals;
uniform float count;
uniform float4 lights[${MAX_LIGHTS}];  // x, y, radius, strength (points)
uniform float3 colours[${MAX_LIGHTS}];

half4 main(float2 xy) {
  half4 a = albedo.eval(xy);
  if (a.a < 0.9) return half4(0);
  half3 n = normals.eval(xy).rgb * 2.0 - 1.0;
  n.y = -n.y; // green points up in the map, y points down on screen
  float3 sum = float3(0);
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

export interface Light { x: number; y: number; radius: number; strength: number; colour: [number, number, number] }
export interface LitSprite { key: string; albedo: number; normal: number; x: number; y: number; w: number; h: number }

const sampling = { filter: FilterMode.Nearest, mipmap: MipmapMode.None };

function LitOne({ s, uniforms }: { s: LitSprite; uniforms: Record<string, unknown> }) {
  // Shared cache: every copy of the island (one is laid out after each zoom) reuses the decoded images.
  const albedo = useSkImage(s.albedo), normal = useSkImage(s.normal);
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

export function LitObjects({ sprites, lights, width, height }: { sprites: LitSprite[]; lights: Light[]; width: number; height: number }) {
  if (!effect || !lights.length) return null;
  const used = lights.slice(0, MAX_LIGHTS);
  const pad = Array.from({ length: MAX_LIGHTS - used.length }, () => ({ x: 0, y: 0, radius: 1, strength: 0, colour: [0, 0, 0] as [number, number, number] }));
  const all = [...used, ...pad];
  const uniforms = { count: used.length, lights: all.map((l) => [l.x, l.y, l.radius, l.strength]), colours: all.map((l) => l.colour) };
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { width, height }]}>
      <Canvas style={{ width, height }}>
        <Group>{sprites.map((s) => <LitOne key={s.key} s={s} uniforms={uniforms} />)}</Group>
      </Canvas>
    </View>
  );
}
