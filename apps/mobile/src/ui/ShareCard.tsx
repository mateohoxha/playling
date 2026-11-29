// A card to share as an image: the creature, its rarity, top traits and island stats.
import * as Linking from 'expo-linking';
import * as Sharing from 'expo-sharing';
import { forwardRef, useRef, type ComponentRef } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { API_URL, type Creature as CreatureT, type Growth } from '../lib/api';
import { PixelText } from './components';
import { Creature, creatureBox } from './Creature';
import { colors, tierColors } from './theme';

const STAGE_NAME = { hatchling: 'Hatchling', juvenile: 'Juvenile', adult: 'Adult' } as const;

/** The link anyone can open: a web card with the island, and a button back into the app. */
export function shareLink(code: string) {
  const open = Linking.createURL(`friend/${code}`);
  return `${API_URL}/c/${code}?open=${encodeURIComponent(open)}`;
}

export const ShareCard = forwardRef<ComponentRef<typeof View>, { creature: CreatureT; growth: Growth; headline?: string }>(function ShareCard({ creature, growth, headline }, ref) {
  const r = creature.rarity;
  const top = growth.traits.filter((t) => t.points > 0).slice(0, 3);
  const landmarks = growth.landmarks.filter((l) => l.level > 0);
  const zoom = 116 / creatureBox(creature.stage);
  return (
    <View ref={ref} collapsable={false} style={styles.card}>
      {headline ? <PixelText bold style={styles.headline}>{headline}</PixelText> : null}
      <View style={styles.row}>
        <View style={styles.portrait}>
          <Creature look={{ code: creature.code, stage: creature.stage, genes: creature.genes, equipped: creature.equipped }} mood={growth.mood.id} zoom={zoom} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <PixelText code style={styles.code}>{creature.code}</PixelText>
          <PixelText style={styles.small}>{creature.hatchLabel} · {STAGE_NAME[creature.stage]}</PixelText>
          <PixelText bold style={{ color: tierColors[r.tier], fontSize: 16 }}>{r.tierName}</PixelText>
          <PixelText style={styles.small}>rarer than {r.rarerThanPercent}%</PixelText>
        </View>
      </View>
      <View style={styles.stats}>
        <Stat n={growth.evolution.finishes} label="finished" />
        <Stat n={growth.evolution.genresPlayed} label="genres" />
        <Stat n={growth.items.length} label="items" />
        <Stat n={landmarks.length} label="landmarks" />
      </View>
      {top.length ? <PixelText style={styles.small}>Top traits: {top.map((t) => `${t.name} ${t.tier}`).join(' · ')}</PixelText> : null}
      <PixelText style={styles.footer}>PLAYLING · grown from real games</PixelText>
    </View>
  );
});

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <PixelText bold style={{ fontSize: 20, color: colors.goldLight }}>{n}</PixelText>
      <PixelText style={{ fontSize: 12, color: colors.parchment }}>{label}</PixelText>
    </View>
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
  card: { width: '100%', maxWidth: 340, alignSelf: 'center', backgroundColor: colors.wood, borderWidth: 5, borderColor: colors.woodDark, padding: 14, gap: 10 },
  headline: { fontSize: 20, color: colors.goldLight, textAlign: 'center' },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  portrait: { width: 122, height: 122, backgroundColor: colors.night, borderWidth: 3, borderColor: colors.woodDark, alignItems: 'center', justifyContent: 'center' },
  code: { fontSize: 24, color: colors.parchment, letterSpacing: 1 },
  small: { fontSize: 14, color: colors.parchment },
  stats: { flexDirection: 'row', backgroundColor: colors.woodDark, paddingVertical: 8 },
  footer: { fontSize: 11, color: colors.parchment, opacity: 0.8, textAlign: 'center', letterSpacing: 1 },
});
