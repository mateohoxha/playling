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
