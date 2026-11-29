import { ActivityIndicator, Pressable, StyleSheet, Text, View, type TextProps, type ViewProps } from 'react-native';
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
  const family = code ? font.strong : bold ? font.bold : size >= DISPLAY_SIZE ? font.display : flat.fontFamily ?? font.regular;
  const fix = !bold && !code && family === font.regular && size < MIN_BODY_SIZE ? { fontSize: MIN_BODY_SIZE } : null;
  return <Text {...props} style={[flat, { fontFamily: family }, code && { letterSpacing: 1 }, fix]} />;
}

/** A wooden panel from the UI kit (pixel frame, bevel and drop shadow). */
export function Panel({ style, children, ...props }: ViewProps) {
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
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={off} onPress={onPress}>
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
  buttonContent: { paddingVertical: 2, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', minHeight: 22 },
  buttonText: { color: colors.woodDark, fontSize: 18, letterSpacing: 0.5 },
});

/** A thin pixel progress bar. */
export function Bar({ value, max, color = colors.gold }: { value: number; max: number; color?: string }) {
  const pct = Math.max(0, Math.min(1, max ? value / max : 0));
  // UI kit bar: Ink outline, dark track, a flat fill with a 1 px light line on top (3 dp per art pixel).
  const [face, light] = color === colors.mint ? ['#83D8B7', '#B5E6B8'] : color === colors.danger ? ['#C8504A', '#EC8460'] : ['#F0C64A', '#FBE48A'];
  return (
    <View style={{ height: 18, borderWidth: 3, borderColor: colors.night, backgroundColor: colors.nightSoft }}>
      {pct > 0 ? <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: face, borderTopWidth: 3, borderTopColor: light }} /> : null}
    </View>
  );
}

/** A small pressable tag, for choices like genres or themes. */
export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress?(): void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }}>
      <NineSlice name={on ? 'chip_on' : 'chip'} contentStyle={{ paddingHorizontal: 2 }}>
        <PixelText style={{ fontSize: 14, color: on ? colors.woodDark : colors.parchment }}>{label}</PixelText>
      </NineSlice>
    </Pressable>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return <PixelText bold style={{ fontSize: 18, color: colors.parchment }}>{children}</PixelText>;
}
