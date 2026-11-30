import { StyleSheet, View } from 'react-native';
import type { Creature } from '../lib/api';
import { Panel, PixelText } from './components';
import { colors, tierColors } from './theme';
import { NineSlice } from './NineSlice';

const GENE_LABELS: Record<string, string> = {
  body: 'Body',
  palette: 'Colour',
  pattern: 'Pattern',
  eyes: 'Eyes',
  ears_horns: 'Ears or horns',
  tail: 'Tail',
  mutation: 'Mutation',
};

export function CreatureCard({ creature }: { creature: Creature }) {
  const r = creature.rarity;
  const rarest = r.genes[r.rarestGene.gene];
  return (
    <Panel>
      <View style={styles.header}>
        <PixelText code style={styles.code}>{creature.code}</PixelText>
        <PixelText style={styles.number}>{creature.hatchLabel}</PixelText>
      </View>
      <NineSlice name="panel_inset" contentStyle={{ gap: 2 }}>
        <PixelText bold style={{ color: tierColors[r.tier] }}>{r.tierName}</PixelText>
        <PixelText style={styles.small}>rarer than {r.rarerThanPercent}% of Playlings</PixelText>
      </NineSlice>
      <PixelText style={styles.small}>
        Rarest gene: {rarest.name} {GENE_LABELS[r.rarestGene.gene].toLowerCase()}, 1 in {r.rarestGene.oneIn.toLocaleString('en-US')}
      </PixelText>
      <View style={styles.genes}>
        {Object.entries(creature.genes).map(([gene, g]) => (
          <View key={gene} style={styles.row}>
            <PixelText style={styles.label}>{GENE_LABELS[gene]}</PixelText>
            <PixelText style={[styles.value, { color: tierColors[r.genes[gene].tier] }]}>{g.name}</PixelText>
          </View>
        ))}
      </View>
      <PixelText style={styles.pending}>
        The sprite shows body, colour and worn items for now. Pattern, eyes, ears, tail and mutation appear as their art is drawn.
      </PixelText>
    </Panel>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  code: { fontSize: 28, color: colors.parchment, letterSpacing: 1 },
  number: { fontSize: 18, color: colors.parchment },
  badge: { borderWidth: 2, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: colors.woodDark, gap: 2 },
  small: { fontSize: 14, color: colors.parchment },
  genes: { backgroundColor: colors.woodDark, padding: 10, gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { color: colors.muted, fontSize: 15 },
  value: { fontSize: 15 },
  pending: { color: colors.parchment, fontSize: 12, opacity: 0.8 },
});
