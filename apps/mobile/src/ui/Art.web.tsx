// Web build: React Native's Image, with pixel art kept sharp. See ./Art.tsx for phones.
import { Image } from 'react-native';
import type { ArtProps } from './Art';

const pixelated = { imageRendering: 'pixelated' } as object;

export function Art({ source, style, resizeMode = 'stretch', onLoad, onError }: ArtProps) {
  return <Image source={source} style={[style, pixelated]} resizeMode={resizeMode} onLoad={onLoad} onError={onError} />;
}
