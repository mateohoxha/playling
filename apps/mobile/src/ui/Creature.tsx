// The creature at any stage, in its palette, with its mood and worn items.
import { GildedGlow } from './fx';
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import * as Adult from '../../assets/sprites/adult';
import * as Emotes from '../../assets/sprites/emotes';
import * as Hatchling from '../../assets/sprites/hatchling';
import { ANCHORS as HD_ANCHORS } from '../../assets/sprites/hd';
import * as Items from '../../assets/sprites/items';
import * as Juvenile from '../../assets/sprites/juvenile';
import { prefetch } from '../lib/preload';
import { API_URL, type Creature as CreatureT, type Equipped, type MoodId } from '../lib/api';
import { PixelText } from './components';
import { Sprite } from './Sprite';
import { colors } from './theme';
import { Art } from './Art';

type Body = 'upright' | 'fourlegged';
type Stage = CreatureT['stage'];
const pixelated = Platform.OS === 'web' ? ({ imageRendering: 'pixelated' } as object) : null;

// Worn-item anchors facing south, in the HD cell's own pixels (tools/hd-sheets.mjs).
const ANCHORS = HD_ANCHORS as unknown as Record<Stage, Record<Body, Record<'hat' | 'held' | 'back', [number, number]>>>;
/** How big a worn item is drawn, in the creature's own (HD) pixels. */
const ITEM_PX: Record<Stage, number> = { hatchling: 30, juvenile: 33, adult: 48 };
const STAGE: Record<Stage, { cell: number; scale: number }> = {
  hatchling: { cell: Hatchling.CELL, scale: Hatchling.SCALE },
  juvenile: { cell: Juvenile.CELL, scale: Juvenile.SCALE },
  adult: { cell: Adult.CELL, scale: Adult.SCALE },
};
const IDLE_FRAMES: Record<Stage, Record<Body, number>> = {
  hatchling: { upright: 4, fourlegged: 8 },
  juvenile: { upright: 4, fourlegged: 8 },
  adult: { upright: 4, fourlegged: 8 },
};
const MOOD_MARK: Partial<Record<MoodId, string>> = { excited: '!', curious: '?', cozy: '♥', sleepy: 'z z' };

/** Bump when art/parts or the server renderer changes, so phones fetch the new sheets. */
const SPRITE_VERSION = 7; // bump when the art changes (sprites are cached as immutable)
const FULL_FRAMES: Record<Body, number> = { upright: 4, fourlegged: 8 };

export interface CreatureLook {
  /** With a code, the server draws the creature with all its parts (pattern, eyes, ears, tail). */
  code?: string;
  stage: Stage;
  genes: Pick<CreatureT['genes'], 'body' | 'palette'>;
  equipped?: Equipped;
}

/** Size of the box a creature takes at a zoom, for layouts. */
export const creatureBox = (stage: Stage, zoom = 1) => STAGE[stage].cell * STAGE[stage].scale * zoom;

/** Animated rows the server draws for every stage (apps/api/src/creature/anim.ts). */
export type CreatureAnim = 'walk' | 'hop' | 'sleep';
const ANIM_FPS: Record<CreatureAnim, number> = { walk: 10, hop: 12, sleep: 3 };

export function Creature({ look, mood = 'content', zoom = 1, onPress, happy = false, anim, flip = false }: {
  look: CreatureLook;
  mood?: MoodId;
  zoom?: number;
  onPress?(): void;
  /** Play the happy emote (wake-up, celebration). */
  happy?: boolean;
  /** Walk, hop or sleep instead of standing (needs a code: the server draws these). */
  anim?: CreatureAnim;
  /** Mirror left to right (walking the other way). */
  flip?: boolean;
}) {
  const { stage } = look;
  const body: Body = look.genes.body.id === 'fourlegged' ? 'fourlegged' : 'upright';
  const pal = look.genes.palette.id;
  const { cell, scale } = STAGE[stage];
  const box = cell * scale * zoom;
  const sleepy = mood === 'sleepy' && !happy;
  const fps = (body === 'upright' ? 4 : 8) * (sleepy ? 0.5 : mood === 'excited' ? 1.5 : 1);

  // The server's sheet has every part; the static palette sheet shows until it loads (and offline).
  const [ready, setReady] = useState<string | null>(null);
  const faceMood = happy || mood === 'excited' ? 'happy' : sleepy ? 'asleep' : 'normal';
  const remote = look.code
    ? `${API_URL}/public/creatures/${encodeURIComponent(look.code)}/sprite.png?stage=${stage}&mood=${faceMood}&v=${SPRITE_VERSION}`
    : null;
  // Fetch every face up front, so a mood change swaps straight to the full creature.
  const remoteBase = look.code ? `${API_URL}/public/creatures/${encodeURIComponent(look.code)}/sprite.png?stage=${stage}` : null;
  useEffect(() => {
    if (remoteBase) prefetch(['normal', 'happy', 'asleep'].map((m) => `${remoteBase}&mood=${m}&v=${SPRITE_VERSION}`));
  }, [remoteBase]);
  // Animated rows: 8 frames on a cell a quarter bigger, bottom-centred over the creature's box.
  // The server draws worn items into these rows, so what's worn is part of the address.
  const eq = ['hat', 'held', 'back'].map((k) => look.equipped?.[k as keyof Equipped] ?? '').join(',');
  const animBase = look.code ? `${API_URL}/public/creatures/${encodeURIComponent(look.code)}/sprite.png?stage=${stage}&v=${SPRITE_VERSION}&eq=${encodeURIComponent(eq)}&anim=` : null;
  useEffect(() => {
    if (animBase) prefetch(['walk', 'hop', 'sleep'].map((a) => animBase + a));
  }, [animBase]);
  const animUri = animBase && anim ? animBase + anim : null;
  const [animReady, setAnimReady] = useState<string | null>(null);
  const abox = Math.round(box * 1.25);
  const animSprite = animUri ? (
    <View pointerEvents="none" style={{ position: 'absolute', left: (box - abox) / 2, top: box - abox, width: abox, height: abox, opacity: animReady === animUri ? 1 : 0 }}>
      <Sprite key={animUri} source={{ uri: animUri }} cell={abox} sheetWidth={8 * abox} sheetHeight={abox} row={0} frames={8} fps={ANIM_FPS[anim!]} onLoad={() => setAnimReady(animUri)} />
    </View>
  ) : null;
  const animShown = !!animUri && animReady === animUri;

  const remoteSprite = remote ? (
    <View style={[StyleSheet.absoluteFill, { opacity: ready === remote ? 1 : 0 }]}>
      <Sprite
        source={{ uri: remote }}
        cell={box}
        sheetWidth={FULL_FRAMES[body] * box}
        sheetHeight={box}
        row={0}
        frames={FULL_FRAMES[body]}
        fps={fps}
        onLoad={() => setReady(remote)}
      />
    </View>
  ) : null;

  let sprite;
  if (remote && ready === remote) {
    sprite = <View style={{ width: box, height: box }} />;
  } else if (stage === 'adult' && (happy || mood === 'excited' || sleepy)) {
    // The Adult has drawn emotes: happy (row 0) and sleepy (row 1), 80 px cells.
    const [w, h] = Emotes.SIZES[body];
    const ec = Emotes.CELL * Emotes.SCALE * zoom;
    sprite = (
      <View style={{ width: box, height: box, alignItems: 'center', justifyContent: 'flex-end', overflow: 'visible' }}>
        <Sprite source={Emotes.sheets[body][pal] ?? Emotes.sheets[body].mint} cell={ec} sheetWidth={w * zoom} sheetHeight={h * zoom} row={sleepy ? 1 : 0} frames={9} fps={sleepy ? 3 : 8} />
      </View>
    );
  } else {
    const M = stage === 'hatchling' ? Hatchling : stage === 'juvenile' ? Juvenile : Adult;
    const [w, h] = M.SIZES[body];
    sprite = <Sprite source={M.sheets[body][pal] ?? M.sheets[body].mint} cell={box} sheetWidth={w * zoom} sheetHeight={h * zoom} row={0} frames={IDLE_FRAMES[stage][body]} fps={fps} />;
  }

  const item = (slot: 'hat' | 'held' | 'back') => {
    const id = look.equipped?.[slot];
    const art = id ? Items.art[id] : null;
    if (!art) return null;
    const [ax, ay] = ANCHORS[stage][body][slot];
    const size = ITEM_PX[stage] * scale * zoom;
    const px = scale * zoom;
    const left = ax * px - size / 2;
    const top = slot === 'hat' ? ay * px - size * 0.62 : ay * px - size / 2;
    const img = <Art source={art.src} style={[{ width: size, height: size }, pixelated]} />;
    return (
      <View key={slot} style={{ position: 'absolute', left, top, width: size, height: size }}>
        {id?.endsWith('_gilded') ? <GildedGlow size={size}>{img}</GildedGlow> : img}
      </View>
    );
  };

  const mark = MOOD_MARK[happy ? 'excited' : mood];
  // While an animated row plays, the server has drawn the worn items into it.
  const content = (
    <View style={{ width: box, height: box }}>
      <View style={{ width: box, height: box, transform: flip ? [{ scaleX: -1 }] : undefined }}>
        {animShown ? null : item('back')}
        <View style={{ opacity: animShown ? 0 : 1 }}>
          {sprite}
          {remoteSprite}
        </View>
        {animSprite}
        {animShown ? null : item('held')}
        {animShown ? null : item('hat')}
      </View>
      {mark && zoom >= 0.6 ? <MoodBubble mark={mark} sleepy={sleepy} zoom={zoom} /> : null}
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={sleepy ? 'Wake your Playling' : 'Pet your Playling'}>
      {content}
    </Pressable>
  ) : content;
}

function MoodBubble({ mark, sleepy, zoom }: { mark: string; sleepy: boolean; zoom: number }) {
  const [t] = useState(() => new Animated.Value(0));
  const native = Platform.OS !== 'web';
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(t, { toValue: 1, duration: sleepy ? 1600 : 500, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
        Animated.timing(t, { toValue: 0, duration: sleepy ? 1600 : 500, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [t, sleepy, native]);
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [0, -6 * zoom] });
  return (
    <Animated.View style={[styles.bubble, { transform: [{ translateY }, { scale: zoom }] }]}>
      <PixelText bold style={styles.bubbleText}>{mark}</PixelText>
    </Animated.View>
  );
}

/** A little hop, for taps and celebrations. */
export function useHop() {
  const [v] = useState(() => new Animated.Value(0));
  const hop = () =>
    Animated.sequence([
      Animated.timing(v, { toValue: -18, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(v, { toValue: 0, duration: 220, easing: Easing.bounce, useNativeDriver: Platform.OS !== 'web' }),
    ]).start();
  return { style: { transform: [{ translateY: v }] }, hop };
}

const styles = StyleSheet.create({
  bubble: {
    position: 'absolute', right: 0, top: 0, minWidth: 34, paddingHorizontal: 8, height: 34,
    backgroundColor: colors.cream, borderWidth: 3, borderColor: colors.night, alignItems: 'center', justifyContent: 'center',
  },
  bubbleText: { color: colors.night, fontSize: 18, lineHeight: 22 },
});
