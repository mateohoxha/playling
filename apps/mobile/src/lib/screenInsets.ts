// Safe-area insets that know which side the notch is on.
//
// In landscape, iOS reports the same left and right inset (about 59 points on Dynamic Island
// iPhones), even though the notch is only on one side. Using both as-is leaves a wide empty strip
// along the side without the notch. This keeps the full inset on the notch side and only clears
// the rounded screen corner on the other, flipping when the phone is turned round.
import * as ScreenOrientation from 'expo-screen-orientation';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context';

/** Enough to keep controls clear of the rounded corner on the side without the notch. */
const CORNER_CLEARANCE = 28;

let orientation = ScreenOrientation.Orientation.UNKNOWN;
const listeners = new Set<() => void>();
let started = false;

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  if (!started && Platform.OS === 'ios') {
    started = true;
    const set = (o: ScreenOrientation.Orientation) => {
      if (o === orientation) return;
      orientation = o;
      listeners.forEach((l) => l());
    };
    ScreenOrientation.getOrientationAsync().then(set).catch(() => undefined);
    ScreenOrientation.addOrientationChangeListener((e) => set(e.orientationInfo.orientation));
  }
  return () => { listeners.delete(onChange); };
}

/** Which side of the screen the notch is on, when that's known (iOS landscape). */
function useNotchSide(): 'left' | 'right' | null {
  const o = useSyncExternalStore(subscribe, () => orientation);
  // Interface orientations: landscape left has the home side on the left, so the top of the phone
  // (the notch) is on the right; landscape right is the other way round.
  if (o === ScreenOrientation.Orientation.LANDSCAPE_LEFT) return 'right';
  if (o === ScreenOrientation.Orientation.LANDSCAPE_RIGHT) return 'left';
  return null;
}

/** Like useSafeAreaInsets, but the side without the notch only clears the rounded corner. */
export function useScreenInsets(): EdgeInsets {
  const insets = useSafeAreaInsets();
  const notch = useNotchSide();
  // Android already reports the cutout side alone; only trim iOS's mirrored landscape insets.
  if (!notch || insets.left !== insets.right || insets.left <= CORNER_CLEARANCE) return insets;
  return notch === 'left'
    ? { ...insets, right: CORNER_CLEARANCE }
    : { ...insets, left: CORNER_CLEARANCE };
}
