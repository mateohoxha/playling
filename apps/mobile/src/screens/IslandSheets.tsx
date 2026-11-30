// The island's panels: stats (growth, landmarks, materials) and the build-mode tray and cards.
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as World from '../../assets/sprites/world';
import { Icon, NineSlice } from '../ui/NineSlice';
import { MATERIAL_NAMES, THEMES, type Island, type IslandObject, type Me } from '../lib/api';
import { Bar, Chip, GoldButton, Panel, PixelText, SectionTitle } from '../ui/components';
import { colors } from '../ui/theme';

export type Mode = { kind: 'view' } | { kind: 'edit' } | { kind: 'place'; ref: string } | { kind: 'move'; id: string };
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

/** Build mode's tray along the bottom: free materials, then every decoration, affordable ones first. */
export function DecorTray({ island, placing, onPick }: { island: Island; placing: string | null; onPick(ref: string): void }) {
  const free = Object.entries(island.materials.free).filter(([, n]) => n > 0);
  return (
    <View style={styles.tray}>
      <NineSlice name="panel_inset" style={{ width: 96 }} contentStyle={styles.matList}>
        <PixelText bold style={{ fontSize: 13, color: colors.parchment }}>Materials</PixelText>
        {free.length ? free.slice(0, 4).map(([m, n]) => (
          <View key={m} style={styles.mat}>
            <Icon name={`mat_${m}`} size={20} />
            <PixelText bold style={{ fontSize: 14, color: colors.goldLight }}>{n}</PixelText>
          </View>
        )) : <PixelText style={styles.tiny}>None free</PixelText>}
      </NineSlice>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 6, alignItems: 'flex-end' }}>
        {[...island.catalog].sort((a, b) => Number(b.affordable) - Number(a.affordable)).map((d) => {
          const art = World.art[d.id];
          return (
            <Pressable
              key={d.id}
              disabled={!d.affordable}
              onPress={() => onPick(d.id)}
              style={[{ width: 96 }, !d.affordable && { opacity: 0.45 }]}
              accessibilityLabel={`${d.name}, ${costText(d.cost)}`}
            >
              <NineSlice name={placing === d.id ? 'slot_selected' : 'slot'} contentStyle={styles.decoInner}>
                {art ? <Image source={art.src} style={{ width: 40, height: 40 }} resizeMode="contain" /> : null}
                <PixelText numberOfLines={1} style={styles.decoName}>{d.name}</PixelText>
                <PixelText numberOfLines={1} style={styles.decoCost}>{costText(d.cost)}</PixelText>
              </NineSlice>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Build mode: a small bubble for the object you tapped, with Remove (landmarks always stay). */
export function RemoveBubble({ selected, busy, onRemove, onClose }: { selected: IslandObject; busy: boolean; onRemove(): void; onClose(): void }) {
  const fixed = selected.kind === 'landmark';
  return (
    <NineSlice name="button_wood" contentStyle={styles.bubble}>
      <View style={{ maxWidth: 170 }}>
        <PixelText bold numberOfLines={1} style={{ fontSize: 14, color: colors.parchment }}>{selected.name}</PixelText>
        <PixelText numberOfLines={1} style={{ fontSize: 13, color: colors.cream }}>
          {fixed ? 'Landmarks always stay' : selected.kind === 'prop' ? 'Free to remove' : `Refunds ${costText(selected.refund ?? {})}`}
        </PixelText>
      </View>
      {!fixed ? (
        <Pressable onPress={onRemove} disabled={busy} accessibilityRole="button" accessibilityLabel={`Remove ${selected.name}`} hitSlop={6}>
          {({ pressed }) => (
            <NineSlice name={pressed ? 'button_ember_pressed' : 'button_ember'} style={{ width: 40, height: 40 }} contentStyle={styles.iconBtn}>
              <Icon name="trash" size={24} />
            </NineSlice>
          )}
        </Pressable>
      ) : null}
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

function Landmarks({ island, onWildcard }: { island: Island; onWildcard(theme: string): void }) {
  const [assigning, setAssigning] = useState(false);
  const started = island.landmarks.filter((l) => l.corner);
  return (
    <Panel>
      <SectionTitle>Landmarks</SectionTitle>
      <PixelText style={styles.small}>Finishing a game builds its theme’s landmark: level 1 at 1 game, 2 at 3, 3 at 6.</PixelText>
      {started.length ? (
        started.map((l) => (
          <View key={l.theme} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <PixelText style={styles.small}>{l.landmark} <PixelText style={styles.tiny}>({l.name})</PixelText></PixelText>
              <PixelText style={styles.small}>{l.level ? `Level ${l.level}` : 'Plot'}</PixelText>
            </View>
            <Bar value={l.credits} max={l.nextLevelAt ?? l.credits} color={colors.mint} />
          </View>
        ))
      ) : (
        <PixelText style={styles.small}>Start a game and its theme gets a corner here.</PixelText>
      )}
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
  tray: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'flex-end' },
  matList: { flex: 1, gap: 2 },
  small: { fontSize: 14, color: colors.parchment },
  tiny: { fontSize: 12, color: colors.muted },
  decoInner: { alignItems: 'center', gap: 0 },
  decoName: { fontSize: 13, color: colors.cream },
  decoCost: { fontSize: 13, color: colors.parchment, textAlign: 'center' },
  matGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  mat: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  matCell: { width: '31%', backgroundColor: colors.woodDark, padding: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 2, borderColor: colors.woodLight, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: colors.woodDark },
});
