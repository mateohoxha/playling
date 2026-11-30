// Player settings kept on this device: music, sounds, vibration and the cleaner font.
// A tiny store outside React, so PixelText and the sound helpers read it without a provider.
import { useSyncExternalStore } from 'react';
import { getValue, setValue } from './flags';

export interface Prefs {
  music: boolean;
  sounds: boolean;
  haptics: boolean;
  /** Accessibility: every text in the clean rounded face, no pixel font. */
  cleanFont: boolean;
}
const DEFAULTS: Prefs = { music: true, sounds: true, haptics: true, cleanFont: false };
let prefs: Prefs = DEFAULTS;
const listeners = new Set<() => void>();

/** Reads the saved settings once at startup (behind the splash). */
export const prefsReady = getValue('prefs').then((raw) => {
  try {
    if (raw) prefs = { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Prefs>) };
  } catch {
    // A broken value falls back to the defaults.
  }
  listeners.forEach((l) => l());
});

export const getPrefs = () => prefs;
export function setPref<K extends keyof Prefs>(k: K, v: Prefs[K]) {
  prefs = { ...prefs, [k]: v };
  setValue('prefs', JSON.stringify(prefs));
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const usePrefs = () => useSyncExternalStore(subscribe, getPrefs, getPrefs);
