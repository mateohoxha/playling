// Checks the Playling data files and shows how the rules play out.
// Run: node scripts/check-data.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const load = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));

const genres = load('data/genres.json').genres;
const themes = load('data/themes.json').themes;
const map = load('data/steam-tag-map.json');
const dna = load('data/dna.json');
const items = load('data/items.json');
const rules = load('data/growth-rules.json');
const fixtures = load('scripts/fixtures/sample-games.json').games;

const genreIds = new Set(genres.map((g) => g.id));
const themeIds = new Set(themes.map((t) => t.id));
const errors = [];
const fail = (msg) => errors.push(msg);

// ---------- 1. Consistency checks ----------
if (genres.length !== 10) fail(`expected 10 genres, got ${genres.length}`);
if (themes.length !== 10) fail(`expected 10 themes, got ${themes.length}`);
for (const [tag, w] of Object.entries(map.genre_tags))
  for (const g of Object.keys(w)) if (!genreIds.has(g)) fail(`genre_tags["${tag}"] -> unknown genre ${g}`);
for (const [tag, w] of Object.entries(map.theme_tags))
  for (const t of Object.keys(w)) if (!themeIds.has(t)) fail(`theme_tags["${tag}"] -> unknown theme ${t}`);
for (const [sg, g] of Object.entries(map.store_genres)) if (g !== null && !genreIds.has(g)) fail(`store_genres["${sg}"] -> ${g}`);
for (const tag of map.ignored_tags)
  if (map.genre_tags[tag] || map.theme_tags[tag]) fail(`"${tag}" is both ignored and mapped`);
for (const [id, o] of Object.entries(map.app_overrides)) {
  for (const g of o.genres) if (!genreIds.has(g)) fail(`override ${id} genre ${g}`);
  if (o.theme && !themeIds.has(o.theme)) fail(`override ${id} theme ${o.theme}`);
}
for (const g of genreIds) {
  if (!Object.values(map.genre_tags).some((w) => g in w)) fail(`genre ${g} has no tags`);
  if ((items.genre_items[g] || []).length !== 3) fail(`genre ${g} needs 3 items`);
}
for (const t of themeIds) {
  if (!Object.values(map.theme_tags).some((w) => t in w)) fail(`theme ${t} has no tags`);
  if (!items.theme_items[t]) fail(`theme ${t} needs a signature item`);
  const th = themes.find((x) => x.id === t);
  if (items.theme_items[t] && items.theme_items[t].id !== th.signature_item) fail(`theme ${t} signature item mismatch`);
}
const itemIds = [...Object.values(items.genre_items).flat(), ...Object.values(items.theme_items)].map((i) => i.id);
if (new Set(itemIds).size !== itemIds.length) fail('duplicate item ids');
for (const [name, gene] of Object.entries(dna.genes)) {
  const sum = gene.options.reduce((s, o) => s + o.odds, 0);
  if (Math.abs(sum - 100) > 1e-9) fail(`gene ${name} odds sum to ${sum}, not 100`);
}

// ---------- 2. Classifier ----------
const A = map.algorithm;
const rankWeight = (i) => 1 / (1 + 0.15 * i);
const ignored = new Set(map.ignored_tags);

export function classify(game) {
  const o = map.app_overrides[game.appid];
  const gs = {}, ts = {};
  game.tags.slice(0, A.tags_considered).forEach((tag, i) => {
    const rw = rankWeight(i);
    if (!ignored.has(tag)) {
      for (const [g, w] of Object.entries(map.genre_tags[tag] || {})) gs[g] = (gs[g] || 0) + w * rw;
      for (const [t, w] of Object.entries(map.theme_tags[tag] || {})) ts[t] = (ts[t] || 0) + w * rw;
    }
  });
  for (const sg of game.store_genres || []) {
    const g = map.store_genres[sg];
    if (g) gs[g] = (gs[g] || 0) + A.store_genre_weight;
  }
  const ranked = Object.entries(gs).sort((a, b) => b[1] - a[1]);
  let outGenres = ranked.length ? [ranked[0][0]] : [A.no_genre_fallback];
  if (ranked[1] && ranked[1][1] >= A.secondary_genre_min_ratio * ranked[0][1]) outGenres.push(ranked[1][0]);
  const tRanked = Object.entries(ts).sort((a, b) => b[1] - a[1]);
  let theme = tRanked.length && tRanked[0][1] >= A.theme_min_score ? tRanked[0][0] : A.no_theme_fallback;

  const ed = map.endless_detection;
  let endlessPts = game.tags.reduce((s, t) => s + (ed.tag_points[t] || 0), 0);
  let endless = endlessPts >= ed.threshold;

  if (o) { outGenres = o.genres; theme = o.theme ?? theme; endless = o.endless; }
  return { genres: outGenres, theme, endless, overridden: !!o, scores: Object.fromEntries(ranked.map(([k, v]) => [k, +v.toFixed(2)])) };
}

console.log('\n== Sample games ==');
for (const g of fixtures) {
  const r = classify(g);
  const raw = classify({ ...g, appid: 'x' }); // what tags alone would say
  const note = r.overridden ? `  (override; tags alone: ${raw.genres.join('+')}, ${raw.theme}, endless=${raw.endless})` : '';
  console.log(`${g.name.padEnd(38)} ${r.genres.join(' + ').padEnd(22)} theme=${r.theme.padEnd(9)} endless=${r.endless}${note}`);
}

// ---------- 3. Rarity examples ----------
const genes = Object.entries(dna.genes);
const prob = (pick) => genes.reduce((p, [name, g]) => p * g.options.find((o) => o.id === pick[name]).odds / 100, 1);
const commonest = Object.fromEntries(genes.map(([n, g]) => [n, g.options.reduce((a, b) => (b.odds > a.odds ? b : a)).id]));
const rarest = Object.fromEntries(genes.map(([n, g]) => [n, g.options.reduce((a, b) => (b.odds < a.odds ? b : a)).id]));
const combos = genes.filter(([n]) => n !== 'mutation').reduce((c, [, g]) => c * g.options.length, 1);
console.log('\n== DNA ==');
console.log(`Base combinations (without mutation): ${combos.toLocaleString('en-US')}`);
console.log(`Most common creature: 1 in ${Math.round(1 / prob(commonest)).toLocaleString('en-US')}`);
console.log(`Rarest creature:      1 in ${Math.round(1 / prob(rarest)).toExponential(2)}`);
const mut = dna.genes.mutation.options.filter((o) => o.id !== 'none').reduce((s, o) => s + o.odds, 0);
console.log(`Any mutation: ${mut.toFixed(2)}%`);

// ---------- 4. Growth simulation ----------
// Three players over one year, to check that variety and finishing beat hours.
const T = rules.trait_points, tiers = T.tiers;
const tierOf = (p) => tiers.filter((t) => p >= t.points).length;
function simulate(player) {
  const pts = Object.fromEntries([...genreIds].map((g) => [g, 0]));
  const played = new Set(); let finishes = 0, hoursPts = 0;
  for (const game of player.games) {
    const w = game.manual ? rules.sources.manual_finish.weight : 1;
    const wp = game.manual ? rules.sources.manual_playtime.weight : 1;
    let add = T.game_started * w;
    if (!played.has(game.genre)) add += T.first_game_in_genre_bonus * w;
    played.add(game.genre);
    if (game.finished) { add += T.finish * w; finishes++; }
    if (game.endless) {
      const steps = [['m1', 5], ['m2', 10], ['m3', 30], ['m4', 100]].filter(([, h]) => game.hours >= h);
      for (const [m] of steps) add += T.endless_milestones[m] * w;
      if (game.hours >= 30) finishes++; // m3 counts as a finish for evolution
    }
    // playtime trickle: per-day cap, then per-game cap
    const days = Math.ceil(game.hours / Math.max(game.hoursPerDay, 1e-9));
    const trickle = Math.min(Math.min(game.hoursPerDay, T.playtime_daily_cap) * days, T.playtime_per_game_cap) * wp;
    add += trickle; hoursPts += trickle;
    pts[game.genre] += add;
  }
  const stage = finishes >= 10 && played.size >= 7 ? 'Adult' : finishes >= 3 && played.size >= 4 ? 'Juvenile' : 'Hatchling';
  const total = Object.values(pts).reduce((a, b) => a + b, 0);
  const top = Object.entries(pts).filter(([, p]) => p > 0).sort((a, b) => b[1] - a[1]).map(([g, p]) => `${g} t${tierOf(p)}`).slice(0, 4);
  return { stage, finishes, genres: played.size, total: Math.round(total), fromHours: Math.round(hoursPts), hours: player.games.reduce((s, g) => s + g.hours, 0), top };
}
const G = (genre, hours, finished, hoursPerDay = 2, manual = false, endless = false) => ({ genre, hours, finished, hoursPerDay, manual, endless });
const players = {
  'Variety player (14 games, 10 genres, 10 finished, ~250 h)': { games: [
    G('rpg', 60, true), G('action', 15, true), G('puzzle', 8, true), G('adventure', 12, true), G('horror', 7, true),
    G('strategy', 30, true), G('cozy', 25, true), G('shooter', 10, true), G('simulation', 40, false), G('action', 12, true),
    G('rpg', 20, false), G('puzzle', 5, true), G('sports', 6, false), G('adventure', 4, false)] },
  'Grinder (1 endless shooter, 1,500 h, 5 h a day)': { games: [G('shooter', 1500, false, 5, false, true)] },
  'Console player, manual only (same games as variety player)': { games: [
    G('rpg', 60, true, 2, true), G('action', 15, true, 2, true), G('puzzle', 8, true, 2, true), G('adventure', 12, true, 2, true),
    G('horror', 7, true, 2, true), G('strategy', 30, true, 2, true), G('cozy', 25, true, 2, true), G('shooter', 10, true, 2, true),
    G('simulation', 40, false, 2, true), G('action', 12, true, 2, true), G('rpg', 20, false, 2, true), G('puzzle', 5, true, 2, true),
    G('sports', 6, false, 2, true), G('adventure', 4, false, 2, true)] },
};
console.log('\n== One year of growth (trait points) ==');
for (const [name, p] of Object.entries(players)) {
  const r = simulate(p);
  console.log(`${name}\n   ${r.stage}, ${r.finishes} finishes, ${r.genres} genres, ${r.hours} h played -> ${r.total} trait points (${r.fromHours} from hours). Top: ${r.top.join(', ')}`);
}

// ---------- Credits achievements ----------
const creditsData = load('data/credits.json');
for (const [appid, g] of Object.entries(creditsData.games)) {
  if (!g.achievements?.length) fail(`credits ${appid}: no achievements`);
  for (const a of g.achievements ?? []) if (typeof a.percent !== 'number') fail(`credits ${appid} ${a.api}: run node scripts/refresh-credits.mjs`);
}
console.log(`\n== Credits achievements: ${Object.keys(creditsData.games).length} games curated ==`);

// ---------- Live tag check (node scripts/check-data.mjs --live) ----------
if (process.argv.includes('--live')) {
  const res = await fetch('https://api.steampowered.com/IStoreService/GetTagList/v1/?language=english');
  const live = new Set((await res.json()).response.tags.map((t) => t.name.trim()));
  const ours = new Set([...Object.keys(map.genre_tags), ...Object.keys(map.theme_tags), ...map.ignored_tags, ...Object.keys(map.endless_detection.tag_points)]);
  const unknown = [...ours].filter((t) => !live.has(t));
  const unmapped = [...live].filter((t) => !ours.has(t));
  console.log(`\n== Live Steam tags: ${live.size}; ours not on Steam: ${unknown.length}; Steam tags we don't map: ${unmapped.length} ==`);
  if (unknown.length) fail(`tags not on Steam: ${unknown.join(', ')}`);
}

if (errors.length) { console.error('\nERRORS:\n - ' + errors.join('\n - ')); process.exit(1); }
console.log('\nAll data checks passed.');
