// The creature at any stage, in its palette, with its mood and worn items.
import { GildedGlow } from './fx';
import { useEffect, useState } from 'react';
import { Animated, Easing, Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import * as Adult from '../../assets/sprites/adult';
import * as Emotes from '../../assets/sprites/emotes';
import { hatchlingSheets, HATCHLING_SCALE } from '../../assets/sprites/hatchling';
import * as Items from '../../assets/sprites/items';
import * as Juvenile from '../../assets/sprites/juvenile';
import { API_URL, type Creature as CreatureT, type Equipped, type MoodId } from '../lib/api';
import { PixelText } from './components';
import { Sprite } from './Sprite';
import { colors } from './theme';

type Body = 'upright' | 'fourlegged';
type Stage = CreatureT['stage'];
const pixelated = Platform.OS === 'web' ? ({ imageRendering: 'pixelated' } as object) : null;

// Anchors facing south, from art/playling-sprites-v1.json (pixels in one cell).
const ANCHORS: Record<Stage, Record<Body, Record<'hat' | 'held' | 'back', [number, number]>>> = {
  hatchling: { upright: { hat: [16, 5], held: [23, 23], back: [16, 23] }, fourlegged: { hat: [16, 6], held: [16, 20], back: [16, 22] } },
  juvenile: { upright: { hat: [23, 8], held: [35, 35], back: [24, 35] }, fourlegged: { hat: [23, 8], held: [23, 31], back: [23, 33] } },
  adult: { upright: { hat: [32, 4], held: [47, 47], back: [32, 46] }, fourlegged: { hat: [31, 4], held: [31, 40], back: [31, 44] } },
};
/** How big a worn item is drawn, in the creature's own pixels. */
const ITEM_PX: Record<Stage, number> = { hatchling: 15, juvenile: 20, adult: 24 };
const STAGE: Record<Stage, { cell: number; scale: number }> = {
  hatchling: { cell: 32, scale: HATCHLING_SCALE },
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
const SPRITE_VERSION = 2; // bump when the art changes (sprites are cached as immutable)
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

export function Creature({ look, mood = 'content', zoom = 1, onPress, happy = false }: {
  look: CreatureLook;
  mood?: MoodId;
  zoom?: number;
  onPress?(): void;
  /** Play the happy emote (wake-up, celebration). */
  happy?: boolean;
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
  } else if (stage === 'hatchling') {
    sprite = <Sprite source={hatchlingSheets[pal] ?? hatchlingSheets.mint} cell={box} sheetWidth={512 * scale * zoom} sheetHeight={96 * scale * zoom} row={body === 'upright' ? 1 : 2} frames={IDLE_FRAMES.hatchling[body]} fps={fps} />;
  } else {
    const M = stage === 'juvenile' ? Juvenile : Adult;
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
    const img = <Image source={art.src} style={[{ width: size, height: size }, pixelated]} />;
    return (
      <View key={slot} style={{ position: 'absolute', left, top, width: size, height: size }}>
        {id?.endsWith('_gilded') ? <GildedGlow size={size}>{img}</GildedGlow> : img}
      </View>
    );
  };

  const mark = MOOD_MARK[happy ? 'excited' : mood];
  const content = (
    <View style={{ width: box, height: box }}>
      {item('back')}
      {sprite}
      {remoteSprite}
      {item('held')}
      {item('hat')}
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
