// Materials, explained: the popup after a Steam sync (what each game earned, then the icons fly into
// the Decorate button) and the one-time tip the first time the Decorate tray opens.
import { feel } from '../lib/sound';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import * as World from '../../assets/sprites/world';
import Animated, { Easing, FadeIn, FadeOut, ZoomIn, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { GENRE_MATERIAL, GENRE_SHORT, GENRES, MATERIAL_NAMES, type Island, type SyncEarned } from '../lib/api';
import { GoldButton, PixelText } from '../ui/components';
import { Icon, NineSlice } from '../ui/NineSlice';
import { colors } from '../ui/theme';
import { Art } from '../ui/Art';

const amounts = (m: Record<string, number>) => Object.entries(m).sort((a, b) => b[1] - a[1]);

function Amounts({ materials, big }: { materials: Record<string, number>; big?: boolean }) {
  return (
    <View style={styles.amounts}>
      {amounts(materials).map(([m, n]) => (
        <View key={m} style={styles.amount} accessibilityLabel={`${n} ${MATERIAL_NAMES[m] ?? m}`}>
          <Icon name={`mat_${m}`} size={big ? 24 : 20} />
          <PixelText bold style={[styles.plus, big && { fontSize: 16 }]}>+{n}</PixelText>
        </View>
      ))}
    </View>
  );
}

/** After a sync: the materials each game earned. Collect sends them flying into the Decorate button. */
export function EarnedPopup({ earned, onCollect }: { earned: SyncEarned; onCollect(): void }) {
  const { width, height } = useWindowDimensions();
  const games = earned.games.slice(0, 6);
  const more = earned.games.length - games.length;
  return (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={[StyleSheet.absoluteFill, styles.scrim]}>
      <Animated.View entering={ZoomIn.duration(220)} style={{ width: Math.min(460, width - 80), maxHeight: height - 32 }}>
        <NineSlice name="panel_wood" contentStyle={{ gap: 8 }}>
          <View style={styles.head}>
            <Icon name="sparkle" size={32} />
            <PixelText bold style={styles.title}>Materials earned</PixelText>
          </View>
          <NineSlice name="panel_inset" style={{ flexShrink: 1 }} contentStyle={{ flexShrink: 1 }}>
            <ScrollView style={{ maxHeight: height - 230 }} contentContainerStyle={{ gap: 6 }}>
              {games.map((g) => (
                <View key={g.appid} style={styles.row}>
                  <PixelText numberOfLines={1} style={styles.game}>{g.name}</PixelText>
                  <Amounts materials={g.materials} />
                </View>
              ))}
              {more > 0 ? <PixelText style={styles.muted}>and {more} more game{more === 1 ? '' : 's'}</PixelText> : null}
            </ScrollView>
          </NineSlice>
          <View style={styles.row}>
            <PixelText bold style={[styles.game, { color: colors.goldLight }]}>Total</PixelText>
            <Amounts materials={earned.total} big />
          </View>
          <GoldButton label="Collect" onPress={() => { feel('gain', 'success'); onCollect(); }} />
        </NineSlice>
      </Animated.View>
    </Animated.View>
  );
}

/** Material icons flying from the middle of the screen into the Decorate button, one after another. */
export function FlyingMaterials({ mats, to, onLand, onDone }: { mats: string[]; to: { x: number; y: number }; onLand(): void; onDone(): void }) {
  const { width, height } = useWindowDimensions();
  const from = { x: width / 2, y: height / 2 };
  useEffect(() => {
    const timers = mats.map((_, i) => setTimeout(onLand, i * STAGGER + FLIGHT));
    timers.push(setTimeout(onDone, (mats.length - 1) * STAGGER + FLIGHT + 120));
    return () => timers.forEach(clearTimeout);
    // Runs once per flight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {mats.map((m, i) => <Flyer key={`${m}${i}`} mat={m} delay={i * STAGGER} from={{ x: from.x + (i - (mats.length - 1) / 2) * 30, y: from.y }} to={to} />)}
    </View>
  );
}
const STAGGER = 110, FLIGHT = 650, ICON = 32;

function Flyer({ mat, delay, from, to }: { mat: string; delay: number; from: { x: number; y: number }; to: { x: number; y: number } }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(delay, withTiming(1, { duration: FLIGHT, easing: Easing.inOut(Easing.cubic) }));
  }, [t, delay]);
  const style = useAnimatedStyle(() => {
    const p = t.value;
    // A short arc upwards, shrinking into the button.
    const x = from.x + (to.x - from.x) * p;
    const y = from.y + (to.y - from.y) * p - Math.sin(Math.PI * p) * 70;
    return {
      opacity: p >= 1 ? 0 : 1,
      transform: [{ translateX: x - ICON / 2 }, { translateY: y - ICON / 2 }, { scale: 1.3 - 0.7 * p }],
    };
  });
  return (
    <Animated.View style={[styles.flyer, style]}>
      <Icon name={`mat_${mat}`} size={ICON} />
    </Animated.View>
  );
}

/** A landmark was just built: show it, then let the player choose where it goes. */
export function LandmarkPopup({ landmark, onPlace, onLater }: { landmark: Island['landmarkTray'][number]; onPlace(): void; onLater(): void }) {
  const { width } = useWindowDimensions();
  const art = World.art[landmark.art];
  useEffect(() => feel('unlock', 'success'), []);
  return (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={[StyleSheet.absoluteFill, styles.scrim]}>
      <Animated.View entering={ZoomIn.duration(240)} style={{ width: Math.min(460, width - 80) }}>
        <NineSlice name="panel_wood" contentStyle={styles.landmark}>
          {art ? <Art source={art.src} style={{ width: 128, height: 128 }} resizeMode="contain" /> : null}
          <View style={{ flex: 1, gap: 6 }}>
            <View style={styles.head}>
              <Icon name="sparkle" size={24} />
              <PixelText bold style={styles.lmKicker}>Landmark built!</PixelText>
            </View>
            <PixelText bold style={styles.title}>{landmark.name}</PixelText>
            <PixelText style={styles.lmBody}>Your {landmark.themeName} games built it. It waits in your Decorate tray until you choose a spot.</PixelText>
            <GoldButton label="Place it" onPress={onPlace} />
            <GoldButton kind="plain" label="Later" onPress={onLater} />
          </View>
        </NineSlice>
      </Animated.View>
    </Animated.View>
  );
}

/** First time in the Decorate tray: where materials come from. */
export function MaterialsTip({ onClose }: { onClose(): void }) {
  const { width } = useWindowDimensions();
  return (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={[StyleSheet.absoluteFill, styles.scrim]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close tip" />
      <Animated.View entering={ZoomIn.duration(220)} style={{ width: Math.min(520, width - 80) }}>
        <NineSlice name="panel_parchment" contentStyle={{ gap: 8 }}>
          <PixelText bold style={styles.tipTitle}>Materials come from your games</PixelText>
          <PixelText style={styles.tipBody}>
            Every genre you play gives its own material. Starting, playing and finishing games earns more, and you spend them here on decorations.
          </PixelText>
          <View style={styles.grid}>
            {GENRES.map((g) => (
              <View key={g.id} style={styles.cell}>
                <Icon name={`mat_${GENRE_MATERIAL[g.id]}`} size={24} />
                <PixelText numberOfLines={1} style={styles.cellText}>{GENRE_SHORT[g.id]}</PixelText>
              </View>
            ))}
          </View>
          <GoldButton label="Got it" onPress={onClose} />
        </NineSlice>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(31,23,36,0.55)', alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 22, color: colors.parchment },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  game: { flex: 1, fontSize: 14, color: colors.cream },
  muted: { fontSize: 13, color: colors.muted, paddingHorizontal: 4 },
  amounts: { flexDirection: 'row', gap: 8 },
  amount: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  plus: { fontSize: 14, color: colors.goldLight },
  flyer: { position: 'absolute', left: 0, top: 0 },
  landmark: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lmKicker: { fontSize: 15, color: colors.goldLight },
  lmBody: { fontSize: 14, color: colors.cream },
  tipTitle: { fontSize: 18, color: colors.woodDark },
  tipBody: { fontSize: 14, color: colors.woodDark },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 4 },
  cell: { width: '20%', flexDirection: 'row', alignItems: 'center', gap: 3 },
  cellText: { flex: 1, fontSize: 13, color: colors.woodDark },
});
