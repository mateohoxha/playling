import { ActivityIndicator, Pressable, StyleSheet, Text, View, type TextProps, type ViewProps } from 'react-native';
import { colors, font } from './theme';

export function PixelText({ style, bold, ...props }: TextProps & { bold?: boolean }) {
  return <Text {...props} style={[styles.text, bold && { fontFamily: font.bold }, style]} />;
}

/** A wooden panel with a hard pixel border. */
export function Panel({ style, ...props }: ViewProps) {
  return (
    <View style={[styles.panelOuter, style]}>
      <View style={styles.panelInner} {...props} />
    </View>
  );
}

export function GoldButton({ label, onPress, disabled, busy, kind = 'gold' }: {
  label: string;
  onPress(): void;
  disabled?: boolean;
  busy?: boolean;
  kind?: 'gold' | 'plain';
}) {
  const plain = kind === 'plain';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        plain ? styles.buttonPlain : null,
        pressed && { transform: [{ translateY: 2 }], borderBottomWidth: 2 },
        (disabled || busy) && { opacity: 0.5 },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={colors.woodDark} />
      ) : (
        <PixelText bold style={[styles.buttonText, plain && { color: colors.parchment }]}>{label}</PixelText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  text: { fontFamily: font.regular, color: colors.cream, fontSize: 16 },
  panelOuter: { borderWidth: 3, borderColor: colors.woodDark, backgroundColor: colors.woodDark, padding: 3 },
  panelInner: { backgroundColor: colors.wood, borderWidth: 2, borderColor: colors.woodLight, padding: 16, gap: 12 },
  button: {
    backgroundColor: colors.gold,
    borderWidth: 3,
    borderBottomWidth: 5,
    borderColor: colors.goldDark,
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignItems: 'center',
    minHeight: 52,
    justifyContent: 'center',
  },
  buttonPlain: { backgroundColor: 'transparent', borderColor: colors.woodLight },
  buttonText: { color: colors.woodDark, fontSize: 18, letterSpacing: 0.5 },
});

/** A thin pixel progress bar. */
export function Bar({ value, max, color = colors.gold }: { value: number; max: number; color?: string }) {
  const pct = Math.max(0, Math.min(1, max ? value / max : 0));
  return (
    <View style={{ height: 10, backgroundColor: colors.woodDark, borderWidth: 2, borderColor: colors.woodDark }}>
      <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: color }} />
    </View>
  );
}

/** A small pressable tag, for choices like genres or themes. */
export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress?(): void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      style={{ borderWidth: 2, borderColor: on ? colors.gold : colors.woodLight, backgroundColor: on ? colors.goldDark : colors.woodDark, paddingVertical: 6, paddingHorizontal: 10 }}
    >
      <PixelText style={{ fontSize: 14, color: on ? colors.cream : colors.parchment }}>{label}</PixelText>
    </Pressable>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return <PixelText bold style={{ fontSize: 18, color: colors.parchment }}>{children}</PixelText>;
}
