// The game HUD drawn over the full-screen island: wooden buttons, the Playling's portrait badge, and
// side panels that slide in from the right so the island stays in view. Same UI kit as the rest
// of the app (tools/build-ui.mjs).
import * as ScreenOrientation from 'expo-screen-orientation';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInRight, SlideOutRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InSheet, PixelText } from './components';
import { Icon, NineSlice } from './NineSlice';
import { colors } from './theme';

/** A square wooden HUD button with an icon, and a short label under it (the right-hand column). */
export function HudButton({ icon, label, onPress, active, gold, size = 52 }: {
  icon: string;
  label: string;
  onPress(): void;
  active?: boolean;
  gold?: boolean;
  size?: number;
}) {
  const base = gold || active ? 'button_gold' : 'button_wood';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active }} hitSlop={4} style={{ alignItems: 'center', width: size }}>
      {({ pressed }) => (
        <>
          <NineSlice name={pressed ? (`${base}_pressed` as const) : base} style={{ width: size, height: size }} contentStyle={styles.hudInner}>
            <Icon name={icon} size={32} />
          </NineSlice>
          <PixelText bold numberOfLines={1} style={styles.hudLabel}>{label}</PixelText>
        </>
      )}
    </Pressable>
  );
}

/** A small round-cornered control (zoom, time of day, settings): an icon and optional text. */
export function HudChip({ icon, text, onPress, on, label }: { icon?: string; text?: string; onPress(): void; on?: boolean; label: string }) {
  const base = on ? 'button_gold' : 'button_wood';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}>
      {({ pressed }) => (
        <NineSlice name={pressed ? (`${base}_pressed` as const) : base} style={{ height: 44, minWidth: 44 }} contentStyle={styles.chipInner}>
          {icon ? <Icon name={icon} size={24} /> : null}
          {text ? <PixelText bold style={{ fontSize: 14, color: on ? colors.woodDark : colors.cream }}>{text}</PixelText> : null}
        </NineSlice>
      )}
    </Pressable>
  );
}

/**
 * The HUD's distance from each screen edge. In landscape iOS reports the same safe inset on both
 * sides, but only one side has the camera cut-out; the other only has a rounded corner. Things in the
 * middle of the edges can sit close to that side.
 */
/** Gap between the right-hand button column and a plain screen edge. */
const MIDDLE = 22;

export function useHudEdges() {
  const insets = useSafeAreaInsets();
  const [notch, setNotch] = useState<'left' | 'right' | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    // Interface landscape-left has the top of the phone (the cut-out) on the right, and vice versa.
    const side = (o: ScreenOrientation.Orientation) =>
      o === ScreenOrientation.Orientation.LANDSCAPE_LEFT ? 'right' : o === ScreenOrientation.Orientation.LANDSCAPE_RIGHT ? 'left' : null;
    ScreenOrientation.getOrientationAsync().then((o) => setNotch(side(o))).catch(() => undefined);
    const sub = ScreenOrientation.addOrientationChangeListener((e) => setNotch(side(e.orientationInfo.orientation)));
    return () => ScreenOrientation.removeOrientationChangeListener(sub);
  }, []);
  const near = 12;
  return {
    top: Math.max(insets.top, 8),
    bottom: Math.max(insets.bottom, 8),
    // Corners stay inside the safe area; the middle of the plain side can come in close.
    left: Math.max(insets.left, near),
    right: Math.max(insets.right, near),
    middleLeft: notch === 'left' ? Math.max(insets.left, near) : MIDDLE,
    middleRight: notch === 'right' ? Math.max(insets.right, near) : MIDDLE,
  };
}

/** The compact portrait badge in the top-left corner: who this is, how they feel, how close the next stage is. */
export function PortraitBadge({ portrait, title, code, subtitle, progress, onPress }: {
  /** Draws the creature so its box is `box` points square; the badge centres it in its window. */
  portrait(box: number): ReactNode;
  title?: string;
  code?: string;
  subtitle: string;
  progress?: number;
  onPress?(): void;
}) {
  const inner = PORTRAIT - 4, box = inner * 1.15; // a touch bigger than the window, so the body (not the empty canvas) fills it
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={`${code ?? title}, ${subtitle}`}>
      {({ pressed }) => (
        <NineSlice name={pressed ? 'button_wood_pressed' : 'button_wood'} contentStyle={styles.badgeInner}>
          <View style={styles.portrait}>
            <View style={{ position: 'absolute', left: (inner - box) / 2, top: (inner - box) / 2 }}>{portrait(box)}</View>
          </View>
          <View style={{ gap: 2, width: 128 }}>
            {code ? <PixelText code numberOfLines={1} style={styles.badgeCode}>{code}</PixelText> : null}
            {title ? <PixelText bold numberOfLines={1} style={styles.badgeCode}>{title}</PixelText> : null}
            <PixelText numberOfLines={1} style={styles.badgeSub}>{subtitle}</PixelText>
            {progress !== undefined ? (
              <View style={styles.miniTrack}>
                <View style={[styles.miniFill, { width: `${Math.round(Math.min(1, progress) * 100)}%`, backgroundColor: progress >= 1 ? colors.mint : colors.gold }]} />
              </View>
            ) : null}
          </View>
        </NineSlice>
      )}
    </Pressable>
  );
}
const PORTRAIT = 44;

/** A side panel that slides in from the right over the island; tapping the island side closes it. */
export function SidePanel({ title, icon, onClose, children, wide }: {
  title: string;
  icon?: string;
  onClose(): void;
  children: ReactNode;
  wide?: boolean;
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const w = Math.min(wide ? 680 : 580, Math.max(400, width * (wide ? 0.66 : 0.58)), width - 40);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(160)} style={[StyleSheet.absoluteFill, styles.scrim]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close panel" />
      </Animated.View>
      <Animated.View
        entering={SlideInRight.duration(240)}
        exiting={SlideOutRight.duration(180)}
        style={[styles.sheet, { width: w + insets.right, paddingRight: insets.right, paddingTop: Math.max(insets.top, 8), paddingBottom: Math.max(insets.bottom, 8) }]}
      >
        <NineSlice name="panel_wood" style={{ flex: 1 }} contentStyle={{ flex: 1, gap: 8 }}>
          <View style={styles.sheetHead}>
            {icon ? <Icon name={icon} size={32} /> : null}
            <PixelText bold style={styles.sheetTitle} numberOfLines={1}>{title}</PixelText>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}>
              {({ pressed }) => (
                <NineSlice name={pressed ? 'button_wood_pressed' : 'button_wood'} style={{ width: 40, height: 40 }} contentStyle={styles.closeInner}>
                  <Icon name="close" size={24} />
                </NineSlice>
              )}
            </Pressable>
          </View>
          <NineSlice name="panel_inset" style={{ flex: 1 }} contentStyle={{ flex: 1 }}>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
              <InSheet.Provider value>{children}</InSheet.Provider>
            </ScrollView>
          </NineSlice>
        </NineSlice>
      </Animated.View>
    </View>
  );
}

/** A short message over the island (errors, confirmations, hints). */
export function Toast({ text, tone = 'info', style }: { text: string; tone?: 'info' | 'error' | 'hint'; style?: StyleProp<ViewStyle> }) {
  return (
    <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(160)} style={style} pointerEvents="none">
      <NineSlice name={tone === 'error' ? 'button_ember' : tone === 'hint' ? 'panel_parchment' : 'panel_wood'}>
        <PixelText style={{ fontSize: 15, color: tone === 'hint' ? colors.woodDark : colors.cream, textAlign: 'center' }}>{text}</PixelText>
      </NineSlice>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  hudInner: { flex: 1, alignItems: 'center', justifyContent: 'center', marginTop: -2 },
  hudLabel: { fontSize: 12, lineHeight: 14, color: colors.cream, letterSpacing: 0.3, marginTop: -1, textShadowColor: colors.night, textShadowOffset: { width: 1, height: 1 }, textShadowRadius: 0 },
  chipInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 30 },
  badgeInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  portrait: { width: PORTRAIT, height: PORTRAIT, overflow: 'hidden', backgroundColor: colors.nightSoft, borderWidth: 2, borderColor: colors.woodDark, borderRadius: 4 },
  badgeCode: { fontSize: 15, color: colors.parchment },
  badgeSub: { fontSize: 13, color: colors.cream },
  miniTrack: { height: 6, borderRadius: 3, backgroundColor: colors.night, overflow: 'hidden', marginTop: 2 },
  miniFill: { height: '100%', borderRadius: 3 },
  scrim: { backgroundColor: 'rgba(31,23,36,0.35)' },
  sheet: { position: 'absolute', right: 0, top: 0, bottom: 0, paddingLeft: 0 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sheetTitle: { flex: 1, fontSize: 22, color: colors.parchment },
  closeInner: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sheetBody: { padding: 2, gap: 14 },
});
