// The backdrop behind every screen: a deep dusk gradient with a soft glow at the top, a faint pixel
// star field that twinkles, and a hint of sea at the bottom. Quiet on purpose, so the art stays the
// star; drawn once at the app root.
import { useEffect, useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

const hash = (i: number, k: number) => {
  let h = (i * 374761393 + k * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export function ScreenBackground() {
  const { width, height } = useWindowDimensions();
  const stars = useMemo(() => Array.from({ length: 34 }, (_, i) => ({
    x: Math.round(hash(i, 1) * width / 2) * 2,
    y: Math.round(hash(i, 2) * height * 0.62 / 2) * 2,
    s: hash(i, 3) < 0.2 ? 4 : 2,
    d: hash(i, 4) * 6000,
    p: 3000 + hash(i, 5) * 4000,
  })), [width, height]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#2B2140" />
            <Stop offset="0.55" stopColor="#1F1724" />
            <Stop offset="1" stopColor="#16202E" />
          </LinearGradient>
          <RadialGradient id="glow" cx="50%" cy="0%" r="70%">
            <Stop offset="0" stopColor="#7A5FA0" stopOpacity={0.35} />
            <Stop offset="1" stopColor="#7A5FA0" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill="url(#sky)" />
        <Rect x={0} y={0} width={width} height={height * 0.6} fill="url(#glow)" />
      </Svg>
      {stars.map((st, i) => <Star key={i} {...st} />)}
    </View>
  );
}

function Star({ x, y, s, d, p }: { x: number; y: number; s: number; d: number; p: number }) {
  const v = useSharedValue(0.25);
  useEffect(() => {
    v.value = withDelay(d, withRepeat(withSequence(withTiming(0.9, { duration: p * 0.3, easing: Easing.steps(3) }), withTiming(0.25, { duration: p * 0.7, easing: Easing.steps(3) })), -1));
  }, [v, d, p]);
  const style = useAnimatedStyle(() => ({ opacity: v.value }));
  return <Animated.View style={[{ position: 'absolute', left: x, top: y, width: s, height: s, backgroundColor: s > 2 ? '#F6D67A' : '#BFAEB3' }, style]} />;
}
