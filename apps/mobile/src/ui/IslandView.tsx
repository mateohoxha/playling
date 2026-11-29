// Draws an island in isometric view: the server-rendered ground plus every placed object, which can be
// tapped in edit mode. Geometry lives in ./iso (mirrors apps/api/src/island/ground.ts).
import { useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { PixelText } from './components';
import * as World from '../../assets/sprites/world';
import { API_URL, type IslandObject } from '../lib/api';
import { colors } from './theme';
import { IslandFX, LIGHT_ART, lightStrength, PHASES, PHASE_LABEL, usePhase, type Phase } from './fx';
import { LitObjects, type Light, type LitSprite } from './lighting';
import { isoArtSize, isoCell, isoDiamond, isoPoint, MARGIN } from './iso';

const pixelated = Platform.OS === 'web' ? ({ imageRendering: 'pixelated' } as object) : null;

export function IslandView({ size, window: w, objects, groundUrl, editing = false, selectedId, onTile, onObject, maxWidth }: {
  size: number;
  window: { x0: number; y0: number };
  objects: IslandObject[];
  groundUrl: string;
  editing?: boolean;
  selectedId?: string | null;
  onTile?(x: number, y: number): void;
  onObject?(o: IslandObject): void;
  maxWidth?: number;
}) {
  const { width: screen } = useWindowDimensions();
  const [zoom, setZoom] = useState(1);
  const [timeOverride, setTimeOverride] = useState<Phase | null>(null);
  const phase = usePhase(timeOverride);
  const cycleTime = () => setTimeOverride((t) => (t === null ? PHASES[0] : PHASES.indexOf(t) === PHASES.length - 1 ? null : PHASES[PHASES.indexOf(t) + 1]));
  const { N, width: artW, height: artH } = isoArtSize(size);
  const frame = Math.min(maxWidth ?? 520, screen - 24);
  const k = (frame * zoom) / artW; // dp per art pixel
  const pxW = artW * k, pxH = artH * k;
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

  // Back to front: things nearer the bottom corner cover the ones behind.
  const sorted = [...objects].sort((a, b) => a.x + a.y + 2 * a.footprint - (b.x + b.y + 2 * b.footprint) || a.x - b.x);
  const selected = objects.find((o) => o.id === selectedId);
  const fx = { N, size, k, objects, origin: w, phase, toScreen, width: pxW, height: pxH, seed: 7 };

  // Real-time lighting after sunset: every light source lights the sprites round it (./lighting).
  const glow = lightStrength(phase);
  const placed = sorted.map((o) => {
    const built = o.kind !== 'landmark' || (o.level ?? 0) > 0, name = built ? o.art : 'signpost', art = World.art[name];
    if (!art) return null;
    const f = o.footprint, u = o.x - w.x0 + MARGIN, v = o.y - w.y0 + MARGIN, front = toScreen(u + f, v + f);
    const wDp = art.w * k, hDp = art.h * k;
    return { o, name, art, f, u, v, x: front.left - wDp / 2, y: front.top - hDp - f * 2 * k, w: wDp, h: hDp };
  }).filter((p) => p !== null);
  const lights: Light[] = glow > 0
    ? placed.filter((p) => p.o.kind === 'landmark' || LIGHT_ART.test(p.name)).map((p) => {
        const cool = /crystal|obelisk|glow_mushroom/.test(p.name), big = p.o.kind === 'landmark';
        return { x: p.x + p.w / 2, y: p.y + p.h * (big ? 0.45 : 0.3), radius: 64 * k * (big ? 2.6 : 2), strength: glow * (big ? 0.9 : 1.3), colour: cool ? [0.55, 0.8, 1] : [1, 0.72, 0.38] };
      })
    : [];
  const lit: LitSprite[] = lights.length
    ? placed.filter((p) => World.normals[p.name]).map((p) => ({ key: p.o.id, albedo: p.art.src, normal: World.normals[p.name], x: p.x, y: p.y, w: p.w, h: p.h }))
    : [];

  const content = (
    <View style={{ width: pxW, height: pxH }}>
      <Image source={{ uri: `${API_URL}${groundUrl}` }} style={[{ width: pxW, height: pxH, position: 'absolute' }, pixelated]} />
      <IslandFX layer="under" {...fx} />
      <Pressable onPress={tap} disabled={!editing} style={StyleSheet.absoluteFill}>
        {editing ? <Grid N={N} size={size} k={k} width={pxW} height={pxH} /> : null}
      </Pressable>
      {selected ? <Footprint N={N} k={k} u={selected.x - w.x0 + MARGIN} v={selected.y - w.y0 + MARGIN} f={selected.footprint} width={pxW} height={pxH} /> : null}
      {sorted.map((o) => {
        const built = o.kind !== 'landmark' || (o.level ?? 0) > 0;
        const art = World.art[built ? o.art : 'signpost'];
        if (!art) return null;
        const f = o.footprint, u = o.x - w.x0 + MARGIN, v = o.y - w.y0 + MARGIN;
        const wDp = art.w * k, hDp = art.h * k, front = toScreen(u + f, v + f);
        return (
          <Pressable
            key={o.id}
            disabled={!editing || !onObject}
            onPress={() => onObject?.(o)}
            accessibilityLabel={o.name}
            style={{ position: 'absolute', left: front.left - wDp / 2, top: front.top - hDp - f * 2 * k, width: wDp, height: hDp }}
          >
            <Image source={art.src} style={[{ width: wDp, height: hDp }, pixelated]} />
          </Pressable>
        );
      })}
      <IslandFX layer="over" {...fx} />
      <LitObjects sprites={lit} lights={lights} width={pxW} height={pxH} />
    </View>
  );

  // Zoomed in, the island pans sideways here and up and down with the page.
  return (
    <View style={{ alignSelf: 'center', width: frame }}>
      <ScrollView horizontal style={{ width: frame }} contentContainerStyle={{ width: Math.max(pxW, frame), justifyContent: 'center' }} showsHorizontalScrollIndicator={zoom > 1}>
        {content}
      </ScrollView>
      <View style={styles.zoom}>
        <Pressable onPress={cycleTime} style={[styles.zoomBtn, timeOverride && styles.zoomOn]} accessibilityLabel={`Time of day: ${PHASE_LABEL[timeOverride ?? 'auto']}`}>
          <PixelText bold style={{ fontSize: 13, color: timeOverride ? colors.woodDark : colors.cream }}>{PHASE_LABEL[timeOverride ?? 'auto']}</PixelText>
        </Pressable>
        {[1, 2, 3].map((z) => (
          <Pressable key={z} onPress={() => setZoom(z)} style={[styles.zoomBtn, zoom === z && styles.zoomOn]} accessibilityLabel={`Zoom ${z}x`}>
            <PixelText bold style={{ fontSize: 13, color: zoom === z ? colors.woodDark : colors.cream }}>{z}x</PixelText>
          </Pressable>
        ))}
      </View>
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

const styles = StyleSheet.create({
  zoom: { position: 'absolute', right: 6, top: 6, flexDirection: 'row', gap: 4 },
  zoomBtn: { paddingHorizontal: 8, paddingVertical: 4, backgroundColor: 'rgba(31,23,36,0.7)', borderWidth: 2, borderColor: colors.woodDark },
  zoomOn: { backgroundColor: colors.gold },
});
