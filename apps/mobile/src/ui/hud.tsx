// The game HUD drawn over the full-screen island: wooden buttons, the Playling's portrait badge, and
// side panels that slide in from the right so the island stays in view. Same UI kit as the rest
// of the app (tools/build-ui.mjs).
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInRight, SlideOutRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bar, InSheet, PixelText } from './components';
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
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active }} hitSlop={4} style={{ alignItems: 'center', width: size + 12 }}>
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

/** The portrait badge in the top-left corner: who this is, how they feel, and how close the next stage is. */
export function PortraitBadge({ portrait, title, code, subtitle, progress, progressLabel, onPress }: {
  portrait: ReactNode;
  title?: string;
  code?: string;
  subtitle: string;
  progress?: number;
  progressLabel?: string;
  onPress?(): void;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={`${code ?? title}, ${subtitle}`}>
      <NineSlice name="panel_wood" contentStyle={styles.badgeInner}>
        <NineSlice name="slot" contentStyle={styles.portrait}>{portrait}</NineSlice>
        <View style={{ gap: 3, width: 150 }}>
          {code ? <PixelText code numberOfLines={1} style={styles.badgeCode}>{code}</PixelText> : null}
          {title ? <PixelText bold numberOfLines={1} style={styles.badgeTitle}>{title}</PixelText> : null}
          <PixelText numberOfLines={1} style={styles.badgeSub}>{subtitle}</PixelText>
          {progress !== undefined ? (
            <View style={{ gap: 2 }}>
              <Bar value={progress} max={1} color={progress >= 1 ? colors.mint : colors.gold} />
              {progressLabel ? <PixelText numberOfLines={1} style={styles.badgeTiny}>{progressLabel}</PixelText> : null}
            </View>
          ) : null}
        </View>
      </NineSlice>
    </Pressable>
  );
}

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
  badgeInner: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  portrait: { width: 64, height: 64, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' },
  badgeCode: { fontSize: 17, color: colors.parchment },
  badgeTitle: { fontSize: 17, color: colors.parchment },
  badgeSub: { fontSize: 13, color: colors.cream },
  badgeTiny: { fontSize: 13, color: colors.muted },
  scrim: { backgroundColor: 'rgba(31,23,36,0.35)' },
  sheet: { position: 'absolute', right: 0, top: 0, bottom: 0, paddingLeft: 0 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sheetTitle: { flex: 1, fontSize: 22, color: colors.parchment },
  closeInner: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sheetBody: { padding: 2, gap: 14 },
});
