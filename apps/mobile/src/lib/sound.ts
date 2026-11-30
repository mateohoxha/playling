// Game feel: sound effects, background music and haptics, each switchable in Settings.
// Sounds and music were made with PixelLab's audio tools (see docs/art-style.md "Sound").
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { getPrefs, usePrefs } from './prefs';

const SOUNDS = {
  tap: require('../../assets/sound/tap.mp3'),
  open: require('../../assets/sound/open.mp3'),
  close: require('../../assets/sound/close.mp3'),
  place: require('../../assets/sound/place.mp3'),
  remove: require('../../assets/sound/remove.mp3'),
  happy: require('../../assets/sound/happy.mp3'),
  wake: require('../../assets/sound/wake.mp3'),
  equip: require('../../assets/sound/equip.mp3'),
  unlock: require('../../assets/sound/unlock.mp3'),
  evolve: require('../../assets/sound/evolve.mp3'),
  hatch: require('../../assets/sound/hatch.mp3'),
  nope: require('../../assets/sound/nope.mp3'),
  gain: require('../../assets/sound/gain.mp3'),
  steps: require('../../assets/sound/steps.mp3'),
} as const;
export type Sound = keyof typeof SOUNDS;
/** Per-sound loudness, so a click never drowns a fanfare. */
const VOLUME: Partial<Record<Sound, number>> = { tap: 0.45, open: 0.5, close: 0.45, steps: 0.35, nope: 0.6, remove: 0.7 };
const MUSIC = { day: require('../../assets/sound/music_day.mp3'), night: require('../../assets/sound/music_night.mp3') };
const MUSIC_VOLUME = 0.32;

// Play alongside the player's own music and respect the silent switch.
setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => undefined);

const players = new Map<Sound, AudioPlayer>();
function player(s: Sound) {
  let p = players.get(s);
  if (!p) {
    p = createAudioPlayer(SOUNDS[s]);
    p.volume = VOLUME[s] ?? 0.8;
    players.set(s, p);
  }
  return p;
}
/** Loads the short sounds up front so the first tap isn't silent. */
export function preloadSounds() {
  for (const s of Object.keys(SOUNDS) as Sound[]) player(s);
}

/** Plays a sound effect from the start (if sounds are on). */
export function sfx(s: Sound) {
  if (!getPrefs().sounds) return;
  try {
    const p = player(s);
    p.seekTo(0).catch(() => undefined);
    p.play();
  } catch {
    // Audio is a nicety: never let it break a tap.
  }
}

type Buzz = 'tap' | 'light' | 'medium' | 'success' | 'warning';
/** A light haptic (if vibration is on). Phones only. */
export function haptic(kind: Buzz = 'light') {
  if (!getPrefs().haptics || Platform.OS === 'web') return;
  const go =
    kind === 'tap' ? Haptics.selectionAsync()
    : kind === 'success' ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    : kind === 'warning' ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
    : Haptics.impactAsync(kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
  go.catch(() => undefined);
}

/** Sound and haptic together: the usual response to a game action. */
export function feel(s: Sound, kind: Buzz = 'light') {
  sfx(s);
  haptic(kind);
}

let track: { name: keyof typeof MUSIC; p: AudioPlayer } | null = null;
/**
 * Background music while the island is on screen: a cozy day loop, and a lullaby at dusk and night.
 * Switching fades are skipped on purpose (expo-audio has none): tracks change only with the phase.
 */
export function useMusic(on: boolean, night: boolean) {
  const { music } = usePrefs();
  const want: keyof typeof MUSIC | null = on && music ? (night ? 'night' : 'day') : null;
  useEffect(() => {
    if (track && track.name !== want) {
      track.p.pause();
      track.p.remove();
      track = null;
    }
    if (want && !track) {
      try {
        const p = createAudioPlayer(MUSIC[want]);
        p.loop = true;
        p.volume = MUSIC_VOLUME;
        p.play();
        track = { name: want, p };
      } catch {
        track = null;
      }
    }
  }, [want]);
  useEffect(() => () => {
    track?.p.pause();
    track?.p.remove();
    track = null;
  }, []);
}
