import { usePrefs } from '../lib/prefs';
import { feel } from '../lib/sound';
import { createContext, useContext } from 'react';
import { ActivityIndicator, View, Pressable, StyleSheet, Text, TextInput, type TextInputProps, type TextProps, type ViewProps } from 'react-native';
import { NineSlice } from './NineSlice';
import { colors, DISPLAY_SIZE, font, MIN_BODY_SIZE } from './theme';

/**
 * App text. bold: the pixel face (titles, names, buttons). Otherwise the body face, switching to the
 * pixel face for big display numbers and headings (DISPLAY_SIZE and up).
 */
export function PixelText({ style, bold, code, ...props }: TextProps & { bold?: boolean; code?: boolean }) {
  const flat = StyleSheet.flatten([styles.text, style]) ?? {};
  const size = flat.fontSize ?? 16;
  // Creature codes are typed by people, so they use the body face (the pixel B/8 and 5/S look alike).
  // The cleaner-font setting (Settings > Accessibility) swaps the pixel face for the rounded one everywhere.
  const { cleanFont } = usePrefs();
  const family = cleanFont
    ? (code || bold || size >= DISPLAY_SIZE ? font.strong : flat.fontFamily && flat.fontFamily !== font.bold && flat.fontFamily !== font.display ? flat.fontFamily : font.regular)
    : code ? font.strong : bold ? font.bold : size >= DISPLAY_SIZE ? font.display : flat.fontFamily ?? font.regular;
  const fix = !bold && !code && family === font.regular && size < MIN_BODY_SIZE ? { fontSize: MIN_BODY_SIZE } : null;
  return <Text {...props} style={[flat, { fontFamily: family }, code && { letterSpacing: 1 }, fix]} />;
}

/** True inside a HUD side panel, where sections drop their own wood frame (no wood-in-wood). */
export const InSheet = createContext(false);

/** A wooden panel from the UI kit (pixel frame, bevel and drop shadow). Inside a side panel it is a plain section. */
export function Panel({ style, children, ...props }: ViewProps) {
  const flat = useContext(InSheet);
  if (flat) {
    return (
      <View style={[styles.section, style]} {...props}>
        {children}
      </View>
    );
  }
  return (
    <NineSlice name="panel_wood" style={style} contentStyle={styles.panelContent} {...props}>
      {children}
    </NineSlice>
  );
}

export function GoldButton({ label, onPress, disabled, busy, kind = 'gold' }: {
  label: string;
  onPress(): void;
  disabled?: boolean;
  busy?: boolean;
  /** gold: primary, plain: secondary (wood), danger: destructive (ember). */
  kind?: 'gold' | 'plain' | 'danger';
}) {
  const base = kind === 'plain' ? 'button_wood' : kind === 'danger' ? 'button_ember' : 'button_gold';
  const off = disabled || busy;
  const text = kind === 'gold' ? colors.woodDark : colors.cream;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={off} onPress={() => { feel('tap', 'tap'); onPress(); }} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      {({ pressed }) => (
        <NineSlice
          name={off ? 'button_disabled' : pressed ? (`${base}_pressed` as const) : base}
          style={{ minHeight: 52 }}
          contentStyle={styles.buttonContent}
        >
          {busy ? (
            <ActivityIndicator color={colors.woodDark} />
          ) : (
            <PixelText bold style={[styles.buttonText, { color: off ? colors.nightSoft : text }]}>{label}</PixelText>
          )}
        </NineSlice>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: font.regular, color: colors.cream, fontSize: 16 },
  panelContent: { padding: 4, gap: 12 },
  section: { gap: 12, paddingHorizontal: 4, paddingBottom: 16, borderBottomWidth: 2, borderBottomColor: 'rgba(138,86,52,0.45)' },
  buttonContent: { paddingVertical: 2, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', minHeight: 22 },
  buttonText: { color: colors.woodDark, fontSize: 18, letterSpacing: 0.5 },
});

/** A thin pixel progress bar. */
export function Bar({ value, max, color = colors.gold }: { value: number; max: number; color?: string }) {
  const pct = Math.max(0, Math.min(1, max ? value / max : 0));
  // HD kit bar: a rounded dark track with a shaded fill (tools/build-ui.mjs).
  const fill = color === colors.mint ? 'bar_mint' : color === colors.danger ? 'bar_ember' : 'bar_gold';
  return (
    <NineSlice name="bar_track" style={{ height: 22 }} contentStyle={{ flex: 1, padding: 0 }}>
      {pct > 0 ? <NineSlice name={fill} style={{ width: `${pct * 100}%`, height: '100%', minWidth: 8 }} /> : null}
    </NineSlice>
  );
}

/** A small pressable tag, for choices like genres or themes. */
export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress?(): void }) {
  return (
    <Pressable onPress={onPress && (() => { feel('tap', 'tap'); onPress(); })} accessibilityRole="button" accessibilityState={{ selected: !!on }}>
      <NineSlice name={on ? 'chip_on' : 'chip'} contentStyle={{ paddingHorizontal: 2 }}>
        <PixelText style={{ fontSize: 14, color: on ? colors.woodDark : colors.parchment }}>{label}</PixelText>
      </NineSlice>
    </Pressable>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return <PixelText bold style={{ fontSize: 18, color: colors.parchment }}>{children}</PixelText>;
}

/** A text field in a kit frame: dark inset by default, parchment (light) on the sign-in card. */
export function Field({ style, light, ...props }: TextInputProps & { light?: boolean }) {
  const flat = StyleSheet.flatten(style) ?? {};
  return (
    <NineSlice name={light ? 'tab_on' : 'panel_inset'} style={{ flex: flat.flex }} contentStyle={{ padding: 0 }}>
      <TextInput
        placeholderTextColor={light ? colors.wood : colors.muted}
        {...props}
        style={[{ fontFamily: font.regular, fontSize: 16, paddingHorizontal: 6, paddingVertical: 6, color: light ? colors.woodDark : colors.cream }, { ...flat, flex: undefined, borderWidth: 0, backgroundColor: 'transparent' }]}
      />
    </NineSlice>
  );
}
