// Draws an island: the server-rendered ground plus every placed object, which can be tapped in edit mode.
import { useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import { PixelText } from './components';
import * as World from '../../assets/sprites/world';
import { API_URL, type IslandObject } from '../lib/api';
import { colors } from './theme';
import { IslandFX, PHASES, PHASE_LABEL, usePhase, type Phase } from './fx';

const MARGIN = 2; // tiles of beach and sea around the island (apps/api/src/island/ground.ts)
const TILE_PX = 32; // art pixels per tile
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
  const total = size + MARGIN * 2;
  const frame = Math.min(maxWidth ?? 520, screen - 24);
  const T = Math.floor((frame / total) * zoom); // dp per tile
  const k = T / TILE_PX; // dp per art pixel
  const px = total * T;

  const tap = (e: GestureResponderEvent) => {
    if (!onTile) return;
    // Phones give locationX/Y; the web build's click events give offsetX/Y instead.
    const ne = e.nativeEvent as typeof e.nativeEvent & { offsetX?: number; offsetY?: number };
    const locationX = ne.locationX ?? ne.offsetX ?? 0, locationY = ne.locationY ?? ne.offsetY ?? 0;
    const x = Math.floor(locationX / T) + w.x0, y = Math.floor(locationY / T) + w.y0;
    if (x >= w.x0 && y >= w.y0 && x < w.x0 + size && y < w.y0 + size) onTile(x, y);
  };

  // Back to front, so lower things overlap the ones behind them.
  const sorted = [...objects].sort((a, b) => a.y + a.footprint - (b.y + b.footprint) || a.x - b.x);

  const content = (
    <View style={{ width: px, height: px }}>
      <Image source={{ uri: `${API_URL}${groundUrl}` }} style={[{ width: px, height: px, position: 'absolute' }, pixelated]} />
      <IslandFX layer="under" total={total} margin={MARGIN} size={size} T={T} k={k} objects={objects} origin={w} phase={phase} seed={7} />
      <Pressable onPress={tap} disabled={!editing} style={{ position: 'absolute', left: MARGIN * T, top: MARGIN * T, width: size * T, height: size * T }}>
        {editing ? <Grid size={size} T={T} /> : null}
      </Pressable>
      {sorted.map((o) => {
        const built = o.kind !== 'landmark' || (o.level ?? 0) > 0;
        const art = World.art[built ? o.art : 'signpost'];
        if (!art) return null;
        const f = o.footprint;
        const wDp = art.w * k * (built ? 1 : 1), hDp = art.h * k;
        const left = (o.x - w.x0 + MARGIN) * T + (f * T - wDp) / 2;
        const top = (o.y - w.y0 + MARGIN + f) * T - hDp;
        const selected = o.id === selectedId;
        return (
          <Pressable
            key={o.id}
            disabled={!editing || !onObject}
            onPress={() => onObject?.(o)}
            accessibilityLabel={o.name}
            style={{ position: 'absolute', left, top, width: wDp, height: hDp }}
          >
            {selected ? <View style={[styles.selected, { left: (wDp - f * T) / 2, top: hDp - f * T, width: f * T, height: f * T }]} /> : null}
            <Image source={art.src} style={[{ width: wDp, height: hDp }, pixelated]} />
          </Pressable>
        );
      })}
      <IslandFX layer="over" total={total} margin={MARGIN} size={size} T={T} k={k} objects={objects} origin={w} phase={phase} seed={7} />
    </View>
  );

  // Zoomed in, the island pans sideways here and up and down with the page.
  return (
    <View style={{ alignSelf: 'center', width: frame }}>
      <ScrollView horizontal style={{ width: frame }} contentContainerStyle={{ width: Math.max(px, frame), justifyContent: 'center' }} showsHorizontalScrollIndicator={zoom > 1}>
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

function Grid({ size, T }: { size: number; T: number }) {
  const lines = [];
  for (let i = 1; i < size; i++) {
    lines.push(<View key={`v${i}`} style={[styles.line, { left: i * T, top: 0, width: 1, height: size * T }]} />);
    lines.push(<View key={`h${i}`} style={[styles.line, { top: i * T, left: 0, height: 1, width: size * T }]} />);
  }
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>{lines}</View>;
}

const styles = StyleSheet.create({
  line: { position: 'absolute', backgroundColor: 'rgba(31,23,36,0.18)' },
  zoom: { position: 'absolute', right: 6, top: 6, flexDirection: 'row', gap: 4 },
  zoomBtn: { paddingHorizontal: 8, paddingVertical: 4, backgroundColor: 'rgba(31,23,36,0.7)', borderWidth: 2, borderColor: colors.woodDark },
  zoomOn: { backgroundColor: colors.gold },
  selected: { position: 'absolute', borderWidth: 2, borderColor: colors.gold, backgroundColor: 'rgba(232,176,74,0.25)' },
});
