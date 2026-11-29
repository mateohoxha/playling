import { useEffect, useState } from 'react';
import { Animated, Easing, Image, Platform } from 'react-native';

const egg = require('../../assets/sprites/egg.png');
const cracked = require('../../assets/sprites/egg_cracked.png');
const W = 32 * 5, H = 32 * 5; // PixelLab art on a 32 x 32 canvas, scaled by 5 in tools/build-sprites.mjs

/** The egg. `shaking` makes it wobble harder and crack, as it does just before hatching. */
export function Egg({ shaking = false }: { shaking?: boolean }) {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const swing = shaking ? 1 : 0.35;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(t, { toValue: swing, duration: shaking ? 70 : 500, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(t, { toValue: -swing, duration: shaking ? 140 : 1000, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(t, { toValue: 0, duration: shaking ? 70 : 500, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
        Animated.delay(shaking ? 0 : 1400),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [shaking, t]);
  const rotate = t.interpolate({ inputRange: [-1, 1], outputRange: ['-12deg', '12deg'] });
  return (
    <Animated.View style={{ transform: [{ translateY: H * 0.4 }, { rotate }, { translateY: -H * 0.4 }] }}>
      <Image source={shaking ? cracked : egg} style={[{ width: W, height: H }, Platform.OS === 'web' ? ({ imageRendering: 'pixelated' } as object) : null]} />
    </Animated.View>
  );
}
