// Game art on phones: expo-image, which keeps decoded pictures in memory and on disk, so art that
// src/lib/preload.ts fetched at startup shows at once instead of loading in one by one.
// The web build uses React Native's Image (./Art.web.tsx), which keeps pixel art sharp there.
import { Image } from 'expo-image';
import { StyleSheet, type ImageSourcePropType, type ImageStyle, type StyleProp } from 'react-native';

export interface ArtProps {
  source: ImageSourcePropType;
  style?: StyleProp<ImageStyle>;
  /** Same names as React Native's Image. Default: stretch to the box (art is drawn at its size). */
  resizeMode?: 'contain' | 'cover' | 'stretch';
  onLoad?(): void;
  onError?(): void;
}

const FIT = { contain: 'contain', cover: 'cover', stretch: 'fill' } as const;

export function Art({ source, style, resizeMode = 'stretch', onLoad, onError }: ArtProps) {
  // expo-image takes the tint as a prop, not a style.
  const { tintColor, ...rest } = StyleSheet.flatten(style) ?? {};
  return (
    <Image
      source={source as never}
      style={rest}
      contentFit={FIT[resizeMode]}
      tintColor={typeof tintColor === 'string' ? tintColor : undefined}
      cachePolicy="memory-disk"
      transition={null}
      onLoad={onLoad && (() => onLoad())}
      onError={onError && (() => onError())}
      accessibilityIgnoresInvertColors
    />
  );
}
