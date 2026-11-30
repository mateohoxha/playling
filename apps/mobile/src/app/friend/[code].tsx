// A friend's Playling: compare creatures and visit their island (view only).
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type Friend, type Profile } from '../../lib/api';
import { useSession } from '../../lib/session';
import { GoldButton, Panel, PixelText, SectionTitle } from '../../ui/components';
import { Creature, creatureBox } from '../../ui/Creature';
import { PHASES, PHASE_LABEL, usePhase, type Phase } from '../../ui/fx';
import { HudButton, HudChip, PortraitBadge, SidePanel } from '../../ui/hud';
import { NineSlice } from '../../ui/NineSlice';
import { freeSpot, IslandView, type Actor } from '../../ui/IslandView';
import { actorPx } from '../../screens/Game';
import { colors, tierColors } from '../../ui/theme';

const STAGE_NAME: Record<string, string> = { hatchling: 'Hatchling', juvenile: 'Juvenile', adult: 'Adult' };
const TIER_RANK: Record<string, number> = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };

export default function FriendScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { call, me, token } = useSession();
  const insets = useSafeAreaInsets();
  const [them, setThem] = useState<Profile | null>(null);
  const [mine, setMine] = useState<Profile | null>(null);
  const [saved, setSaved] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'compare' | 'island'>('island');

  useEffect(() => {
    call<Profile>(`/public/creatures/${code}`).then(setThem).catch((e) => setError((e as Error).message));
  }, [call, code]);
  useEffect(() => {
    if (!token || !me?.creature) return;
    call<Profile>(`/public/creatures/${me.creature.code}`).then(setMine).catch(() => undefined);
    call<Friend[]>('/friends').then((f) => setSaved(f.some((x) => x.code === String(code).toUpperCase()))).catch(() => undefined);
  }, [call, token, me?.creature, code]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const isMe = me?.creature?.code === them?.code;
  const viewport = useWindowDimensions();
  const [zoom, setZoom] = useState(1);
  const [timeOverride, setTimeOverride] = useState<Phase | null>(null);
  const phase = usePhase(timeOverride);
  const cycleTime = () => setTimeOverride((t) => (t === null ? PHASES[0] : PHASES.indexOf(t) === PHASES.length - 1 ? null : PHASES[PHASES.indexOf(t) + 1]));
  const edge = { top: Math.max(insets.top, 10), bottom: Math.max(insets.bottom, 10), left: Math.max(insets.left, 12), right: Math.max(insets.right, 12) };

  if (!them) {
    return (
      <View style={styles.center}>
        <PixelText style={styles.small}>{error ?? `Finding ${code}…`}</PixelText>
        <GoldButton kind="plain" label="Back" onPress={back} />
      </View>
    );
  }

  // A visit: their island fills the screen, view only, with their Playling standing on it.
  const spot = freeSpot(them.island.size, them.island.window, them.island.objects);
  const actor: Actor = {
    ...spot,
    size: (k) => ({ width: actorPx(them.stage, k), height: actorPx(them.stage, k) }),
    render: (k) => <Creature look={them} mood={them.mood.id} zoom={actorPx(them.stage, k) / creatureBox(them.stage)} />,
  };
  return (
    <View style={{ flex: 1 }}>
      <IslandView
        size={them.island.size}
        window={them.island.window}
        objects={them.island.objects}
        groundUrl={them.island.groundUrl}
        viewport={viewport}
        zoom={zoom}
        phase={phase}
        actor={actor}
        inset={{ top: 6, bottom: 6, left: edge.left + 8, right: edge.right + 66 }}
      />
      <View style={[styles.abs, { top: edge.top, left: edge.left }]}>
        <PortraitBadge
          portrait={<Creature look={them} mood={them.mood.id} zoom={60 / creatureBox(them.stage)} />}
          code={them.code}
          subtitle={`${STAGE_NAME[them.stage]} · ${them.rarity.tierName}`}
          onPress={() => setTab('compare')}
        />
      </View>
      <View style={[styles.column, { right: edge.right }]}>
        <HudButton icon="back" label="Back" onPress={back} />
        <HudButton icon="tab_creature" label="Compare" active={tab === 'compare'} onPress={() => setTab('compare')} />
        {!isMe && token && me?.creature ? (
          saved ? (
            <HudButton icon="check" label="Saved" active onPress={async () => { await call(`/friends/${them.code}`, { method: 'DELETE' }); setSaved(false); }} />
          ) : (
            <HudButton icon="plus" label="Save" gold onPress={async () => { await call('/friends', { method: 'POST', body: { code: them.code } }); setSaved(true); }} />
          )
        ) : null}
      </View>
      <View style={[styles.abs, styles.toolbar, { left: edge.left, bottom: edge.bottom }]}>
        <HudChip icon="time" text={PHASE_LABEL[timeOverride ?? 'auto']} on={!!timeOverride} label={`Time of day: ${PHASE_LABEL[timeOverride ?? 'auto']}`} onPress={cycleTime} />
        <HudChip icon="search" text={`${zoom}x`} on={zoom > 1} label={`Zoom ${zoom}x`} onPress={() => setZoom(zoom === 3 ? 1 : zoom + 1)} />
        <NineSlice name="panel_parchment"><PixelText style={{ fontSize: 14, color: colors.woodDark }}>Visiting · view only</PixelText></NineSlice>
      </View>

      {tab === 'compare' ? (
        <SidePanel title={isMe ? 'Your Playling' : 'Visiting a friend'} icon="tab_friends" onClose={() => setTab('island')}>
          <View style={styles.hero}>
            <Creature look={them} mood={them.mood.id} zoom={120 / creatureBox(them.stage)} />
            <View style={{ flex: 1, gap: 4 }}>
              <PixelText code style={styles.code}>{them.code}</PixelText>
              <PixelText style={styles.small}>
                {them.hatchLabel} · {STAGE_NAME[them.stage]} · <Text style={{ color: tierColors[them.rarity.tier] }}>{them.rarity.tierName}</Text>
              </PixelText>
              <PixelText style={styles.muted}>“{them.mood.line}”</PixelText>
            </View>
          </View>
          <Compare mine={isMe ? null : mine} them={them} />
          {them.landmarks.length ? (
            <Panel>
              <SectionTitle>Landmarks</SectionTitle>
              {them.landmarks.map((l) => <PixelText key={l.theme} style={styles.small}>{l.landmark} · level {l.level}</PixelText>)}
            </Panel>
          ) : null}
          <GoldButton kind="plain" label="Look round their island" onPress={() => setTab('island')} />
        </SidePanel>
      ) : null}
    </View>
  );
}

function Compare({ mine, them }: { mine: Profile | null; them: Profile }) {
  if (!mine) {
    return (
      <Panel>
        <SectionTitle>Their Playling</SectionTitle>
        <Row label="Games finished" a={them.finishes} />
        <Row label="Genres played" a={them.genresPlayed} />
        <Row label="Items earned" a={them.itemsEarned} />
        <Row label="Landmarks" a={them.landmarks.length} />
      </Panel>
    );
  }
  const traitNames = [...new Set([...mine.traits, ...them.traits].filter((t) => t.points > 0).map((t) => t.name))].slice(0, 6);
  const tier = (p: Profile, name: string) => p.traits.find((t) => t.name === name)?.tier ?? 0;
  const shared = mine.traits.slice(0, 3).filter((t) => t.points > 0 && them.traits.slice(0, 3).some((x) => x.name === t.name)).map((t) => t.name);
  return (
    <Panel>
      <View style={styles.compareHead}>
        <View style={styles.side}>
          <Creature look={mine} zoom={96 / creatureBox(mine.stage)} />
          <PixelText bold style={styles.small}>You</PixelText>
        </View>
        <PixelText bold style={{ color: colors.gold, fontSize: 22 }}>vs</PixelText>
        <View style={styles.side}>
          <Creature look={them} zoom={96 / creatureBox(them.stage)} />
          <PixelText code style={styles.small}>{them.code}</PixelText>
        </View>
      </View>
      <Row label="Stage" a={STAGE_NAME[mine.stage]} b={STAGE_NAME[them.stage]} />
      <Row label="Rarity" a={mine.rarity.tierName} b={them.rarity.tierName} win={Math.sign(TIER_RANK[mine.rarity.tier] - TIER_RANK[them.rarity.tier])} />
      <Row label="Games finished" a={mine.finishes} b={them.finishes} win={Math.sign(mine.finishes - them.finishes)} />
      <Row label="Genres played" a={mine.genresPlayed} b={them.genresPlayed} win={Math.sign(mine.genresPlayed - them.genresPlayed)} />
      <Row label="Items" a={mine.itemsEarned} b={them.itemsEarned} win={Math.sign(mine.itemsEarned - them.itemsEarned)} />
      <Row label="Landmarks" a={mine.landmarks.length} b={them.landmarks.length} win={Math.sign(mine.landmarks.length - them.landmarks.length)} />
      <Row label="Island" a={`${mine.island.size}²`} b={`${them.island.size}²`} win={Math.sign(mine.island.size - them.island.size)} />
      {traitNames.length ? <PixelText bold style={[styles.small, { marginTop: 6 }]}>Trait tiers</PixelText> : null}
      {traitNames.map((n) => <Row key={n} label={n} a={tier(mine, n)} b={tier(them, n)} win={Math.sign(tier(mine, n) - tier(them, n))} />)}
      <PixelText style={styles.muted}>
        {shared.length ? `You both lean ${shared.join(' and ')}.` : 'Your top traits are different: you play different kinds of games.'}
      </PixelText>
    </Panel>
  );
}

function Row({ label, a, b, win = 0 }: { label: string; a: string | number; b?: string | number; win?: number }) {
  return (
    <View style={styles.row}>
      <PixelText style={[styles.cell, win > 0 && { color: colors.mint }]}>{a}</PixelText>
      <PixelText style={styles.label}>{label}</PixelText>
      {b !== undefined ? <PixelText style={[styles.cell, { textAlign: 'right' }, win < 0 && { color: colors.mint }]}>{b}</PixelText> : <View style={{ width: 80 }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  abs: { position: 'absolute' },
  column: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center', gap: 6 },
  toolbar: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  small: { fontSize: 14, color: colors.parchment },
  muted: { fontSize: 13, color: colors.muted },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  code: { fontSize: 26, color: colors.parchment, letterSpacing: 1 },
  compareHead: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
  side: { alignItems: 'center', gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: colors.woodDark },
  cell: { width: 80, fontSize: 15, color: colors.cream },
  label: { flex: 1, textAlign: 'center', fontSize: 13, color: colors.parchment },
});
