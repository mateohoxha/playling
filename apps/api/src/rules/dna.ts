// Creature DNA: genes from a 64-bit seed. See docs/growth-rules.md section 1.
import { createHash, randomBytes } from 'node:crypto';
import { dna, GENE_NAMES, type GeneOption, type Genes, type GeneName } from './data.js';

export function randomSeed(): bigint {
  return randomBytes(8).readBigUInt64BE();
}

/** uniform(hash(seed, gene)): SHA-256 of seed (8 bytes, big-endian) + gene name, first 8 bytes / 2^64. */
export function geneRoll(seed: bigint, gene: string): number {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(seed);
  const digest = createHash('sha256').update(Buffer.concat([buf, Buffer.from(gene, 'utf8')])).digest();
  return Number(digest.readBigUInt64BE(0)) / 2 ** 64;
}

/**
 * Palette odds with the library nudge: palettes linked to the player's top 2 genres get
 * up to 1.5x odds inside the common and uncommon tiers, and each tier keeps its total.
 */
export function nudgedOptions(gene: GeneName, topGenres: string[]): GeneOption[] {
  const options = dna.genes[gene].options;
  if (gene !== 'palette' || topGenres.length === 0) return options;
  const { max_multiplier, only_tiers } = dna.library_nudge;
  const out = options.map((o) => ({
    ...o,
    odds: only_tiers.includes(o.tier) && o.affinity && topGenres.includes(o.affinity) ? o.odds * max_multiplier : o.odds,
  }));
  for (const tier of only_tiers) {
    const before = options.filter((o) => o.tier === tier).reduce((s, o) => s + o.odds, 0);
    const after = out.filter((o) => o.tier === tier).reduce((s, o) => s + o.odds, 0);
    for (const o of out) if (o.tier === tier) o.odds *= before / after;
  }
  return out;
}

function pick(options: GeneOption[], roll: number): string {
  const total = options.reduce((s, o) => s + o.odds, 0);
  let acc = 0;
  for (const o of options) {
    acc += o.odds / total;
    if (roll < acc) return o.id;
  }
  return options[options.length - 1].id;
}

export function rollGenes(seed: bigint, topGenres: string[] = []): Genes {
  return Object.fromEntries(GENE_NAMES.map((g) => [g, pick(nudgedOptions(g, topGenres), geneRoll(seed, g))])) as Genes;
}

/** One string per gene combination, used to keep every living creature's DNA unique. */
export const dnaKey = (genes: Genes) => GENE_NAMES.map((g) => genes[g]).join('|');
