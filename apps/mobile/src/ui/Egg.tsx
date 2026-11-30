import { useEffect, useState } from 'react';
import { Animated, Easing, Platform } from 'react-native';
import { Art } from './Art';

const egg = require('../../assets/sprites/egg.png');
const cracked = require('../../assets/sprites/egg_cracked.png');
const W = 80 * 2, H = 80 * 2; // HD PixelLab egg on an 80 x 80 canvas, scaled by 2 in tools/build-sprites.mjs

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
      <Art source={shaking ? cracked : egg} style={[{ width: W, height: H }, Platform.OS === 'web' ? ({ imageRendering: 'pixelated' } as object) : null]} />
    </Animated.View>
  );
}
