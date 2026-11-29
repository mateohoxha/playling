// Used instead of the player's real library while no Steam Web API key is set.
// Real Steam apps, so tags and classification still come from the live store.
export const DEMO_LIBRARY: Array<{
  appid: string;
  name: string;
  playtimeMinutes: number;
  achievementsUnlocked: number | null;
  achievementsTotal: number | null;
  /** A curated credits achievement the demo player has (data/credits.json). */
  credits?: string;
}> = [
  { appid: '1174180', name: 'Red Dead Redemption 2', playtimeMinutes: 3120, achievementsUnlocked: null, achievementsTotal: null },
  { appid: '413150', name: 'Stardew Valley', playtimeMinutes: 2640, achievementsUnlocked: null, achievementsTotal: null, credits: 'Achievement_Joja' },
  { appid: '1145360', name: 'Hades', playtimeMinutes: 1410, achievementsUnlocked: null, achievementsTotal: null, credits: 'AchClearAnyRun' },
  { appid: '620', name: 'Portal 2', playtimeMinutes: 610, achievementsUnlocked: null, achievementsTotal: null },
  { appid: '289070', name: "Sid Meier's Civilization VI", playtimeMinutes: 2880, achievementsUnlocked: null, achievementsTotal: null },
  { appid: '730', name: 'Counter-Strike 2', playtimeMinutes: 4200, achievementsUnlocked: null, achievementsTotal: null },
  { appid: '739630', name: 'Phasmophobia', playtimeMinutes: 45, achievementsUnlocked: 3, achievementsTotal: 30 },
  { appid: '105600', name: 'Terraria', playtimeMinutes: 20, achievementsUnlocked: 0, achievementsTotal: 115 },
];
