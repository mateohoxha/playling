// Draws a UI kit 9-slice (tools/build-ui.mjs) around its children: pixel-art corners, 1 px edge strips
// stretched along the sides, and the slice's flat fill in the middle. Edges are uniform along their
// length, so stretching them never blurs.
import { Image, Platform, StyleSheet, View, type ImageSourcePropType, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { icons, slices, UI_SCALE } from '../../assets/ui';

const pixelated = Platform.OS === 'web' ? ({ imageRendering: 'pixelated' } as object) : null;
export type SliceName = keyof typeof slices;

export function NineSlice({ name, style, contentStyle, children, ...rest }: ViewProps & {
  name: SliceName;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const s = slices[name];
  const [l, r, b, t] = s.cap.map((v) => v * UI_SCALE);
  const p = s.pieces;
  // A View holds the position (an Image sized only by top/bottom or left/right collapses on web).
  const img = (src: ImageSourcePropType, st: ViewStyle) => (
    <View pointerEvents="none" style={[{ position: 'absolute' }, st]}>
      <Image source={src} resizeMode="stretch" style={[{ width: '100%', height: '100%' }, pixelated]} />
    </View>
  );
  return (
    <View style={style} {...rest}>
      <View style={[StyleSheet.absoluteFill, { left: l, right: r, top: t, bottom: b, backgroundColor: s.fill, overflow: 'hidden' }]}>
        {s.tile ? <Image source={s.tile} resizeMode="repeat" style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }, pixelated]} /> : null}
      </View>
      {img(p.tl, { left: 0, top: 0, width: l, height: t })}
      {img(p.t, { left: l, right: r, top: 0, height: t })}
      {img(p.tr, { right: 0, top: 0, width: r, height: t })}
      {img(p.l, { left: 0, top: t, bottom: b, width: l })}
      {img(p.r, { right: 0, top: t, bottom: b, width: r })}
      {img(p.bl, { left: 0, bottom: 0, width: l, height: b })}
      {img(p.b, { left: l, right: r, bottom: 0, height: b })}
      {img(p.br, { right: 0, bottom: 0, width: r, height: b })}
      <View style={[{ paddingLeft: l, paddingRight: r, paddingTop: t, paddingBottom: b }, contentStyle]}>{children}</View>
    </View>
  );
}

/** A 24 x 24 HD kit icon (PixelLab), shown at 2 dp per pixel by default. */
export function Icon({ name, size = 48, style }: { name: string; size?: number; style?: StyleProp<ViewStyle> }) {
  const src = icons[name];
  if (!src) return null;
  return <Image source={src} accessibilityIgnoresInvertColors style={[{ width: size, height: size }, style as object, pixelated]} />;
}
