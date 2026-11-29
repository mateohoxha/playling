import { useEffect, useState } from 'react';
import { Animated, Easing, Image, Platform } from 'react-native';

const egg = require('../../assets/sprites/egg.png');
const W = 20 * 6, H = 24 * 6; // tools/build-sprites.mjs draws it at 20 x 24 and scales by 6

/** The egg. `shaking` makes it wobble harder, as it does just before hatching. */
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
    <Animated.View style={{ transform: [{ translateY: H / 2 }, { rotate }, { translateY: -H / 2 }] }}>
      <Image source={egg} style={[{ width: W, height: H }, Platform.OS === 'web' ? ({ imageRendering: 'pixelated' } as object) : null]} />
    </Animated.View>
  );
}
