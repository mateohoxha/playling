// A friend's Playling: compare creatures and visit their island (view only).
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type Friend, type Profile } from '../../lib/api';
import { useSession } from '../../lib/session';
import { GoldButton, Panel, PixelText, SectionTitle } from '../../ui/components';
import { Creature, creatureBox } from '../../ui/Creature';
import { IslandView } from '../../ui/IslandView';
import { colors, tierColors } from '../../ui/theme';
import { NineSlice } from '../../ui/NineSlice';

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
  const [tab, setTab] = useState<'compare' | 'island'>('compare');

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

  return (
    <ScrollView style={{ backgroundColor: 'transparent' }} contentContainerStyle={[styles.page, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 }]}>
      <Pressable onPress={back} accessibilityRole="button">
        <PixelText style={styles.link}>◂ Back</PixelText>
      </Pressable>
      {error ? <PixelText style={{ color: colors.goldLight }}>{error}</PixelText> : null}
      {!them ? (
        !error && <PixelText style={styles.small}>Finding {code}…</PixelText>
      ) : (
        <>
          <View style={styles.hero}>
            <Creature look={them} mood={them.mood.id} />
            <PixelText code style={styles.code}>{them.code}</PixelText>
            <PixelText style={styles.small}>
              {them.hatchLabel} · {STAGE_NAME[them.stage]} · <Text style={{ color: tierColors[them.rarity.tier] }}>{them.rarity.tierName}</Text>
            </PixelText>
            <PixelText style={styles.muted}>“{them.mood.line}”</PixelText>
          </View>
          {!isMe && token && me?.creature ? (
            saved ? (
              <GoldButton kind="plain" label="Saved ✓ · tap to remove" onPress={async () => { await call(`/friends/${them.code}`, { method: 'DELETE' }); setSaved(false); }} />
            ) : (
              <GoldButton label="Save friend" onPress={async () => { await call('/friends', { method: 'POST', body: { code: them.code } }); setSaved(true); }} />
            )
          ) : null}

          <View style={styles.tabs}>
            {(['compare', 'island'] as const).map((t) => (
              <Pressable key={t} onPress={() => setTab(t)} style={{ flex: 1 }} accessibilityRole="tab" accessibilityState={{ selected: tab === t }}>
                <NineSlice name={tab === t ? 'tab_on' : 'tab'} contentStyle={{ alignItems: 'center', paddingVertical: 4 }}>
                  <PixelText bold style={{ color: tab === t ? colors.woodDark : colors.parchment }}>{t === 'compare' ? 'Compare' : 'Visit island'}</PixelText>
                </NineSlice>
              </Pressable>
            ))}
          </View>

          {tab === 'compare' ? <Compare mine={isMe ? null : mine} them={them} /> : (
            <View style={{ gap: 10 }}>
              <IslandView size={them.island.size} window={them.island.window} objects={them.island.objects} groundUrl={them.island.groundUrl} />
              <PixelText style={styles.muted}>
                {them.island.size} × {them.island.size} island. Use 2x or 3x to look closer. Visits are view only.
              </PixelText>
              {them.landmarks.length ? (
                <Panel>
                  <SectionTitle>Landmarks</SectionTitle>
                  {them.landmarks.map((l) => <PixelText key={l.theme} style={styles.small}>{l.landmark} · level {l.level}</PixelText>)}
                </Panel>
              ) : null}
            </View>
          )}
        </>
      )}
    </ScrollView>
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
  page: { paddingHorizontal: 16, gap: 16, maxWidth: 520, width: '100%', alignSelf: 'center' },
  link: { color: colors.parchment, fontSize: 16 },
  small: { fontSize: 14, color: colors.parchment },
  muted: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  hero: { alignItems: 'center', gap: 4 },
  code: { fontSize: 26, color: colors.parchment, letterSpacing: 1 },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, padding: 10, alignItems: 'center', borderWidth: 2, borderColor: colors.woodLight },
  tabOn: { backgroundColor: colors.gold, borderColor: colors.goldDark },
  compareHead: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
  side: { alignItems: 'center', gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: colors.woodDark },
  cell: { width: 80, fontSize: 15, color: colors.cream },
  label: { flex: 1, textAlign: 'center', fontSize: 13, color: colors.parchment },
});
