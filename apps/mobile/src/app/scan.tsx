// Scans a friend's Playling QR and opens their page.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { findCode } from '../lib/api';
import { GoldButton, PixelText } from '../ui/components';
import { colors } from '../ui/theme';

export default function Scan() {
  const [permission, request] = useCameraPermissions();
  const insets = useSafeAreaInsets();
  const done = useRef(false);

  return (
    <View style={{ flex: 1 }}>
      {permission?.granted ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            const code = findCode(data);
            if (!code || done.current) return;
            done.current = true;
            router.replace(`/friend/${code}`);
          }}
        />
      ) : (
        <View style={styles.center}>
          <PixelText style={styles.text}>Playling needs the camera to read a friend’s QR code.</PixelText>
          <GoldButton label="Allow camera" onPress={request} />
        </View>
      )}
      <View style={styles.frameWrap} pointerEvents="none"><View style={styles.frame} /></View>
      <Pressable onPress={() => router.back()} style={[styles.close, { top: Math.max(insets.top, 12), left: Math.max(insets.left, 16) }]} accessibilityRole="button">
        <PixelText bold style={{ color: colors.cream, fontSize: 16 }}>✕ Close</PixelText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  text: { color: colors.cream, fontSize: 16, textAlign: 'center' },
  frameWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  frame: { width: 240, height: 240, borderWidth: 4, borderColor: colors.gold },
  close: { position: 'absolute', padding: 10, backgroundColor: 'rgba(31,23,36,0.7)' },
});
