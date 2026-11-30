// A card to share as an image: the creature, its rarity, top traits and island stats.
import * as Linking from 'expo-linking';
import * as Sharing from 'expo-sharing';
import { forwardRef, useRef, type ComponentRef } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { API_URL, type Creature as CreatureT, type Growth } from '../lib/api';
import Svg, { Defs, Ellipse, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { PixelText } from './components';
import { Icon, NineSlice } from './NineSlice';
import { Creature, creatureBox } from './Creature';
import { colors, tierColors } from './theme';

const PORTRAIT = 124;
const STAGE_NAME = { hatchling: 'Hatchling', juvenile: 'Juvenile', adult: 'Adult' } as const;

/** The link anyone can open: a web card with the island, and a button back into the app. */
export function shareLink(code: string) {
  const open = Linking.createURL(`friend/${code}`);
  return `${API_URL}/c/${code}?open=${encodeURIComponent(open)}`;
}

export const ShareCard = forwardRef<ComponentRef<typeof View>, { creature: CreatureT; growth: Growth; headline?: string; fill?: boolean }>(function ShareCard({ creature, growth, headline, fill }, ref) {
  const r = creature.rarity;
  const top = growth.traits.filter((t) => t.points > 0).slice(0, 3);
  const landmarks = growth.landmarks.filter((l) => l.level > 0);
  const zoom = (PORTRAIT - 12) / creatureBox(creature.stage);
  return (
    <View ref={ref} collapsable={false} style={[styles.wrap, fill && { maxWidth: '100%' }]}>
      <NineSlice name="panel_wood" contentStyle={styles.card}>
        {headline ? <PixelText bold style={styles.headline}>{headline}</PixelText> : null}
        <View style={styles.row}>
          {/* Portrait: the creature on a little patch of island under a soft sky. */}
          <NineSlice name="slot" style={styles.portraitFrame} contentStyle={styles.portraitCenter}>
            <View style={styles.portraitInner}>
            <Svg width={PORTRAIT} height={PORTRAIT} style={StyleSheet.absoluteFill}>
              <Defs>
                <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#3F78B5" />
                  <Stop offset="1" stopColor="#9AD3EE" />
                </LinearGradient>
                <RadialGradient id="halo" cx="50%" cy="55%" r="50%">
                  <Stop offset="0" stopColor={tierColors[r.tier]} stopOpacity={0.55} />
                  <Stop offset="1" stopColor={tierColors[r.tier]} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect x={0} y={0} width={PORTRAIT} height={PORTRAIT} fill="url(#sky)" />
              <Rect x={0} y={0} width={PORTRAIT} height={PORTRAIT} fill="url(#halo)" />
              <Ellipse cx={PORTRAIT / 2} cy={PORTRAIT - 10} rx={PORTRAIT * 0.46} ry={14} fill="#4A8A45" />
              <Ellipse cx={PORTRAIT / 2} cy={PORTRAIT - 12} rx={PORTRAIT * 0.42} ry={10} fill="#78B356" />
            </Svg>
            <Creature look={{ code: creature.code, stage: creature.stage, genes: creature.genes, equipped: creature.equipped }} mood={growth.mood.id} zoom={zoom} />
            </View>
          </NineSlice>
          <View style={{ flex: 1, gap: 6 }}>
            <PixelText code style={styles.code}>{creature.code}</PixelText>
            <PixelText style={styles.small}>{creature.hatchLabel} · {STAGE_NAME[creature.stage]}</PixelText>
            <NineSlice name="chip_on" style={{ alignSelf: 'flex-start' }} contentStyle={{ paddingHorizontal: 4 }}>
              <PixelText bold style={{ color: colors.woodDark, fontSize: 15 }}>{r.tierName}</PixelText>
            </NineSlice>
            <PixelText style={styles.small}>rarer than {r.rarerThanPercent}%</PixelText>
          </View>
        </View>
        <View style={styles.stats}>
          <Stat n={growth.evolution.finishes} label="finished" icon="check" />
          <Stat n={growth.evolution.genresPlayed} label="genres" icon="star" />
          <Stat n={growth.items.length} label="items" icon="gift" />
          <Stat n={landmarks.length} label="landmarks" icon="map" />
        </View>
        {top.length ? <PixelText style={styles.small}>Top traits: {top.map((t) => `${t.name} ${t.tier}`).join(' · ')}</PixelText> : null}
        <PixelText bold style={styles.footer}>PLAYLING · grown from real games</PixelText>
      </NineSlice>
    </View>
  );
});

function Stat({ n, label, icon }: { n: number; label: string; icon: string }) {
  return (
    <NineSlice name="slot" style={{ flex: 1 }} contentStyle={{ alignItems: 'center', gap: 2 }}>
      <Icon name={icon} size={24} />
      <PixelText bold style={{ fontSize: 20, color: colors.goldLight }}>{n}</PixelText>
      <PixelText style={{ fontSize: 13, color: colors.parchment }}>{label}</PixelText>
    </NineSlice>
  );
}

/** Shares the card as an image where the platform can, otherwise the link. */
export function useShareCard() {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const share = async (code: string) => {
    const link = shareLink(code);
    if (Platform.OS !== 'web' && ref.current && (await Sharing.isAvailableAsync())) {
      try {
        const uri = await captureRef(ref, { format: 'png', quality: 1, result: 'tmpfile' });
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: `Meet ${code}`, UTI: 'public.png' });
        return;
      } catch {
        /* fall through to the link */
      }
    }
    await Share.share({ message: `Meet my Playling ${code}: ${link}`, url: link });
  };
  return { ref, share };
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 360, alignSelf: 'center' },
  card: { gap: 10 },
  headline: { fontSize: 22, color: colors.goldLight, textAlign: 'center' },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  portraitFrame: { width: PORTRAIT + 32, height: PORTRAIT + 32 },
  portraitCenter: { alignItems: 'center', justifyContent: 'center' },
  portraitInner: { width: PORTRAIT, height: PORTRAIT, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' },
  code: { fontSize: 22, color: colors.parchment, letterSpacing: 1 },
  small: { fontSize: 14, color: colors.parchment },
  stats: { flexDirection: 'row', gap: 6 },
  footer: { fontSize: 12, color: colors.goldLight, opacity: 0.9, textAlign: 'center', letterSpacing: 1 },
});
