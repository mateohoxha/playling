// The island: landmarks from finished games, and decorating with genre materials.
import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as World from '../../assets/sprites/world';
import { Icon, NineSlice } from '../ui/NineSlice';
import { MATERIAL_NAMES, THEMES, type Island, type IslandObject } from '../lib/api';
import { useSession } from '../lib/session';
import { Bar, Chip, GoldButton, Panel, PixelText, SectionTitle } from '../ui/components';
import { IslandView } from '../ui/IslandView';
import { colors } from '../ui/theme';

type Mode = { kind: 'view' } | { kind: 'edit' } | { kind: 'place'; ref: string } | { kind: 'move'; id: string };
const costText = (cost: Record<string, number>) => Object.entries(cost).map(([m, n]) => `${n} ${MATERIAL_NAMES[m] ?? m}`).join(' + ');

export function IslandTab({ finishesKey }: { finishesKey: number }) {
  const { call } = useSession();
  const [island, setIsland] = useState<Island | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: 'view' });
  const [selected, setSelected] = useState<IslandObject | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => call<Island>('/island').then(setIsland).catch((e) => setMsg((e as Error).message)), [call]);
  useEffect(() => {
    load();
  }, [load, finishesKey]);

  async function run(fn: () => Promise<Island>, done?: string) {
    setBusy(true);
    setMsg(null);
    try {
      setIsland(await fn());
      if (done) setMsg(done);
      return true;
    } catch (e) {
      setMsg((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!island) return <PixelText style={styles.small}>{msg ?? 'Loading your island…'}</PixelText>;
  const editing = mode.kind !== 'view';

  const onTile = async (x: number, y: number) => {
    if (mode.kind === 'place') {
      if (await run(() => call<Island>('/island/objects', { method: 'POST', body: { ref: mode.ref, x, y } }))) setMode({ kind: 'edit' });
    } else if (mode.kind === 'move') {
      if (await run(() => call<Island>(`/island/objects/${mode.id}`, { method: 'PATCH', body: { x, y } }))) {
        setMode({ kind: 'edit' });
        setSelected(null);
      }
    } else {
      setSelected(null);
    }
  };
  const onObject = (o: IslandObject) => {
    if (mode.kind === 'move' || mode.kind === 'place') return;
    setSelected(o);
  };

  const hint =
    mode.kind === 'place' ? `Tap a free spot for the ${island.catalog.find((c) => c.id === mode.ref)?.name}.`
    : mode.kind === 'move' ? `Tap where the ${selected?.name} should go.`
    : mode.kind === 'edit' ? 'Tap something to move or remove it, or pick a decoration below.'
    : null;

  return (
    <View style={{ gap: 16 }}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <SectionTitle>{`Island · ${island.size} × ${island.size}`}</SectionTitle>
          <PixelText style={styles.small}>
            {island.nextRingAt ? `Grows at ${island.nextRingAt} finished games (${island.finishes} so far)` : 'Full size for now'}
          </PixelText>
        </View>
        <GoldButton kind={editing ? 'gold' : 'plain'} label={editing ? 'Done' : 'Decorate'} onPress={() => { setMode(editing ? { kind: 'view' } : { kind: 'edit' }); setSelected(null); setMsg(null); }} />
      </View>

      <IslandView
        size={island.size}
        window={island.window}
        objects={island.objects}
        groundUrl={island.groundUrl}
        editing={editing}
        selectedId={selected?.id}
        onTile={onTile}
        onObject={onObject}
      />
      {hint ? <PixelText style={styles.hint}>{hint}</PixelText> : null}
      {msg ? <PixelText style={styles.msg}>{msg}</PixelText> : null}

      {selected && mode.kind === 'edit' ? (
        <Panel>
          <SectionTitle>{selected.name}</SectionTitle>
          <PixelText style={styles.small}>
            {selected.kind === 'landmark'
              ? (selected.level ?? 0) > 0 ? `Landmark, level ${selected.level}. Landmarks are trophies: they never cost anything and always stay.` : 'This corner gets its landmark when you finish a game in this theme.'
              : selected.kind === 'prop' ? 'A free prop from this theme. Moving and removing are free.'
              : `Removing gives back ${costText(selected.refund ?? {})}.`}
          </PixelText>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <GoldButton kind="plain" label="Move" onPress={() => setMode({ kind: 'move', id: selected.id })} />
            {selected.kind !== 'landmark' ? (
              <GoldButton
                kind="plain"
                label="Remove"
                busy={busy}
                onPress={async () => { if (await run(() => call<Island>(`/island/objects/${selected.id}`, { method: 'DELETE' }))) setSelected(null); }}
              />
            ) : null}
            <GoldButton kind="plain" label="Close" onPress={() => setSelected(null)} />
          </View>
        </Panel>
      ) : null}

      {editing ? <Catalog island={island} placing={mode.kind === 'place' ? mode.ref : null} onPick={(ref) => { setSelected(null); setMode({ kind: 'place', ref }); }} /> : null}
      <Materials island={island} />
      <Landmarks island={island} onWildcard={(theme) => run(() => call<Island>('/island/wildcards', { method: 'POST', body: { theme } }), 'Wildcard credit added.')} />
    </View>
  );
}

function Catalog({ island, placing, onPick }: { island: Island; placing: string | null; onPick(ref: string): void }) {
  return (
    <Panel>
      <SectionTitle>Decorations</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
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
                {art ? <Image source={art.src} style={{ width: 56, height: 56 * Math.min(1.4, art.h / art.w) }} resizeMode="contain" /> : null}
                <PixelText numberOfLines={1} style={styles.decoName}>{d.name}</PixelText>
                <PixelText numberOfLines={2} style={styles.decoCost}>{costText(d.cost)}</PixelText>
              </NineSlice>
            </Pressable>
          );
        })}
      </ScrollView>
      <PixelText style={styles.small}>Small 5, medium 15, large 40. Moving is free and removing refunds everything.</PixelText>
    </Panel>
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
          <View key={m} style={styles.mat}>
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
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  small: { fontSize: 14, color: colors.parchment },
  tiny: { fontSize: 12, color: colors.muted },
  hint: { color: colors.goldLight, fontSize: 15, textAlign: 'center' },
  msg: { color: colors.cream, fontSize: 14, textAlign: 'center' },
  decoInner: { alignItems: 'center', gap: 4 },
  deco: { width: 92, padding: 6, gap: 4, alignItems: 'center', backgroundColor: colors.woodDark, borderWidth: 2, borderColor: colors.woodDark },
  decoName: { fontSize: 12, color: colors.cream },
  decoCost: { fontSize: 11, color: colors.parchment, textAlign: 'center' },
  matGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  mat: { width: '31%', backgroundColor: colors.woodDark, padding: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 2, borderColor: colors.woodLight, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: colors.woodDark },
});
