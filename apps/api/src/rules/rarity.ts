// Rarity from designed odds (used until 10,000 creatures exist). See docs/growth-rules.md section 2.
import { dna, GENE_NAMES, type Genes } from './data.js';
import { geneRoll } from './dna.js';

const share = (gene: string, id: string) => dna.genes[gene].options.find((o) => o.id === id)!.odds / 100;

export const rarityScore = (genes: Genes) => GENE_NAMES.reduce((s, g) => s + -Math.log10(share(g, genes[g])), 0);

const TIERS = [
  { id: 'legendary', name: 'Legendary', top: 0.01 },
  { id: 'epic', name: 'Epic', top: 0.05 },
  { id: 'rare', name: 'Rare', top: 0.15 },
  { id: 'uncommon', name: 'Uncommon', top: 0.4 },
  { id: 'common', name: 'Common', top: 1 },
];

// Score distribution of creatures rolled at designed odds, sampled once. Deterministic seeds,
// so every server agrees on percentiles.
const SAMPLE = 100_000;
const sampled: number[] = (() => {
  const scores: number[] = [];
  for (let i = 0; i < SAMPLE; i++) {
    const seed = BigInt(i) * 0x9e3779b97f4a7c15n & 0xffffffffffffffffn;
    let s = 0;
    for (const g of GENE_NAMES) {
      const options = dna.genes[g].options;
      const r = geneRoll(seed, g);
      let acc = 0, odds = options[options.length - 1].odds;
      for (const o of options) { acc += o.odds / 100; if (r < acc) { odds = o.odds; break; } }
      s += -Math.log10(odds / 100);
    }
    scores.push(s);
  }
  return scores.sort((a, b) => a - b);
})();

/** Share of sampled creatures with a lower score (0..1). */
function percentile(score: number): number {
  let lo = 0, hi = sampled.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (sampled[mid] < score) lo = mid + 1; else hi = mid; }
  return lo / sampled.length;
}

export interface Rarity {
  tier: string;
  tierName: string;
  /** Rarer than this many percent of Playlings. */
  rarerThanPercent: number;
  rarestGene: { gene: string; option: string; oneIn: number };
  genes: Record<string, { option: string; name: string; tier: string; oneIn: number }>;
}

export function rarityOf(genes: Genes): Rarity {
  const p = percentile(rarityScore(genes));
  const tier = TIERS.find((t) => 1 - p <= t.top) ?? TIERS[TIERS.length - 1];
  const perGene = Object.fromEntries(
    GENE_NAMES.map((g) => {
      const o = dna.genes[g].options.find((x) => x.id === genes[g])!;
      return [g, { option: o.id, name: o.name, tier: o.tier, oneIn: Math.round(100 / o.odds) }];
    }),
  );
  const rarest = GENE_NAMES.reduce((a, b) => (share(b, genes[b]) < share(a, genes[a]) ? b : a));
  return {
    tier: tier.id,
    tierName: tier.name,
    rarerThanPercent: Math.floor(p * 100),
    rarestGene: { gene: rarest, option: genes[rarest], oneIn: Math.round(1 / share(rarest, genes[rarest])) },
    genes: perGene,
  };
}
