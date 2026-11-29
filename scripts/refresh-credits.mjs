// Fills in names and global unlock percentages for the curated credits achievements in data/credits.json,
// and fails if a listed achievement is not in the game's real Steam schema.
// Run: node scripts/refresh-credits.mjs   (reads STEAM_API_KEY from the environment or apps/api/.env)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(root, 'data/credits.json');
let key = process.env.STEAM_API_KEY;
const envFile = join(root, 'apps/api/.env');
if (!key && existsSync(envFile)) key = readFileSync(envFile, 'utf8').match(/^STEAM_API_KEY=(.+)$/m)?.[1]?.trim();
if (!key) throw new Error('Set STEAM_API_KEY (the schema endpoint needs it)');

const getJson = async (url) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${new URL(url).pathname} answered ${res.status}`);
  return res.json();
};

const data = JSON.parse(readFileSync(file, 'utf8'));
const problems = [];
for (const [appid, game] of Object.entries(data.games)) {
  const schema = await getJson(`https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/?key=${key}&appid=${appid}&l=english`);
  const pct = await getJson(`https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v0002/?gameid=${appid}`);
  const byApi = new Map((schema?.game?.availableGameStats?.achievements ?? []).map((a) => [a.name, a]));
  const share = new Map((pct?.achievementpercentages?.achievements ?? []).map((a) => [a.name, Number(a.percent)]));
  for (const a of game.achievements) {
    const s = byApi.get(a.api);
    if (!s) { problems.push(`${appid} ${game.name}: ${a.api} is not in the Steam schema`); continue; }
    a.name = s.displayName;
    if (s.description) a.description = s.description; else delete a.description;
    a.percent = Math.round((share.get(a.api) ?? 0) * 10) / 10;
  }
}
data.refreshed = new Date().toISOString().slice(0, 10);
writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`Refreshed ${Object.keys(data.games).length} games in data/credits.json`);
