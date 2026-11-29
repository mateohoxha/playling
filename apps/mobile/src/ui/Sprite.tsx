import { useEffect, useState } from 'react';
import { Image, Platform, View, type ImageSourcePropType } from 'react-native';

/**
 * Plays one row of a pre-scaled sprite sheet. Sheets are scaled up at build time
 * (tools/build-sprites.mjs), so the image is shown at 1:1 and never smoothed.
 */
export function Sprite({ source, cell, sheetWidth, sheetHeight, row, frames, startCol = 0, fps = 6, onLoad }: {
  source: ImageSourcePropType;
  cell: number;
  sheetWidth: number;
  sheetHeight: number;
  row: number;
  frames: number;
  startCol?: number;
  fps?: number;
  onLoad?(): void;
}) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (frames <= 1) return;
    const id = setInterval(() => setFrame((f) => (f + 1) % frames), 1000 / fps);
    return () => clearInterval(id);
  }, [frames, fps]);
  return (
    <View style={{ width: cell, height: cell, overflow: 'hidden' }}>
      <Image
        source={source}
        onLoad={onLoad}
        style={[
          { position: 'absolute', width: sheetWidth, height: sheetHeight, left: -(startCol + frame) * cell, top: -row * cell },
          Platform.OS === 'web' ? ({ imageRendering: 'pixelated' } as object) : null,
        ]}
      />
    </View>
  );
}
