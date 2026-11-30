// Fetches and decodes the app's art before it is needed, so screens open with every picture already
// there instead of popping in one by one. On phones the art goes into expo-image's memory and disk
// caches, which ../ui/Art draws from; Skia images for the night lighting are kept here too.
//
// In Expo Go each picture is a request to the dev server (over the tunnel that is ~150 ms each);
// in a real build the files ship inside the app and this takes a moment.
import { Skia, type SkImage } from '@shopify/react-native-skia';
import { Asset } from 'expo-asset';
import { Image as ExpoImage } from 'expo-image';
import { useEffect, useState } from 'react';
import { Image, Platform } from 'react-native';
import * as Items from '../../assets/sprites/items';
import * as World from '../../assets/sprites/world';
import { icons, slices, toggles } from '../../assets/ui';

const uri = (mod: number): string | undefined => {
  try {
    return Asset.fromModule(mod).uri;
  } catch {
    return undefined;
  }
};

function uris(mods: (number | undefined)[]) {
  return mods.filter((m): m is number => typeof m === 'number').map(uri).filter((u): u is string => !!u);
}

/** Fetches pictures into the image cache. Never rejects. */
export function prefetch(urls: string[]): Promise<unknown> {
  if (!urls.length) return Promise.resolve();
  if (Platform.OS === 'web') return Promise.all(urls.map((u) => Image.prefetch(u).catch(() => false)));
  return ExpoImage.prefetch(urls, 'memory-disk').catch(() => false);
}

/**
 * The art nearly every screen shows: UI panels and icons, island objects and landmarks, worn items.
 * Resolves when it has all loaded, or after `maxWait` ms so a slow connection never holds the app.
 */
export function preloadArt(maxWait = 3000): Promise<void> {
  const ui = Object.values(slices).flatMap((s) => [...Object.values(s.pieces), s.tile]);
  const all = uris([...ui, ...Object.values(icons), ...flat(toggles), ...Object.values(World.art).map((a) => a.src), ...Object.values(Items.art).map((a) => a.src)]);
  // The 9-slice centre tiles repeat, which only React Native's Image does, so warm its cache too.
  if (Platform.OS !== 'web') for (const u of uris(Object.values(slices).map((s) => s.tile))) Image.prefetch(u).catch(() => undefined);
  const done = prefetch(all).then(() => undefined);
  return Promise.race([done, new Promise<void>((r) => setTimeout(r, maxWait))]);
}

function flat(v: unknown): number[] {
  if (typeof v === 'number') return [v];
  if (v && typeof v === 'object') return Object.values(v).flatMap(flat);
  return [];
}

// Skia images (the graded island after dark, and its lighting), decoded once and shared by every copy of the island.
const skCache = new Map<number | string, SkImage | Promise<SkImage | null>>();

function loadSk(mod: number | string): Promise<SkImage | null> {
  const hit = skCache.get(mod);
  if (hit) return hit instanceof Promise ? hit : Promise.resolve(hit);
  const u = typeof mod === 'string' ? mod : uri(mod);
  const p = (u ? Skia.Data.fromURI(u).then((d) => Skia.Image.MakeImageFromEncoded(d)) : Promise.resolve(null))
    .then((img) => {
      if (img) skCache.set(mod, img);
      else skCache.delete(mod);
      return img;
    })
    .catch(() => {
      skCache.delete(mod);
      return null;
    });
  skCache.set(mod, p);
  return p;
}

/** A Skia image for a bundled picture (or a URL), from the shared cache (null until it has loaded). */
export function useSkImage(mod: number | string): SkImage | null {
  // The image lives in state (not read from the cache during render), so React re-renders with it
  // once it has loaded; the React Compiler would otherwise keep the first, empty read.
  const [img, setImg] = useState<{ mod: number | string; img: SkImage | null }>(() => ({ mod, img: cached(mod) }));
  useEffect(() => {
    if (img.mod === mod && img.img) return;
    let live = true;
    loadSk(mod).then((i) => live && setImg({ mod, img: i }));
    return () => { live = false; };
  }, [mod, img]);
  return img.mod === mod ? img.img : cached(mod);
}

function cached(mod: number | string): SkImage | null {
  const hit = skCache.get(mod);
  return hit && !(hit instanceof Promise) ? hit : null;
}
