// Friends: share your Playling, add others by code or QR, and visit them.
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { findCode, type Friend, type Me } from '../lib/api';
import { useSession } from '../lib/session';
import { GoldButton, Panel, PixelText, SectionTitle } from '../ui/components';
import { Creature, creatureBox } from '../ui/Creature';
import { ShareCard, shareLink, useShareCard } from '../ui/ShareCard';
import { colors, font, tierColors } from '../ui/theme';

export function FriendsTab({ me }: { me: Me }) {
  const { call } = useSession();
  const creature = me.creature!;
  const { ref, share } = useShareCard();
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const link = shareLink(creature.code);

  const load = useCallback(() => call<Friend[]>('/friends').then(setFriends).catch(() => setFriends([])), [call]);
  useEffect(() => {
    load();
  }, [load]);

  function open() {
    const c = findCode(code);
    if (!c) return setMsg('Codes look like KITO-7F3A.');
    if (c === creature.code) return setMsg("That's your own Playling.");
    setMsg(null);
    setCode('');
    router.push(`/friend/${c}`);
  }

  return (
    <View style={{ gap: 20 }}>
      <Panel>
        <SectionTitle>Your Playling’s card</SectionTitle>
        <ShareCard ref={ref} creature={creature} growth={me.growth!} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><GoldButton label="Share" onPress={() => share(creature.code)} /></View>
          <View style={{ flex: 1 }}>
            <GoldButton
              kind="plain"
              label={copied ? 'Copied!' : 'Copy link'}
              onPress={async () => { await Clipboard.setStringAsync(link); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
            />
          </View>
        </View>
      </Panel>

      <Panel>
        <SectionTitle>Compare in person</SectionTitle>
        <PixelText style={styles.small}>A friend scans this in Playling to compare creatures and visit your island.</PixelText>
        <View style={styles.qr}>
          <QRCode value={link} size={200} color={colors.night} backgroundColor={colors.cream} />
        </View>
        <PixelText code style={styles.code}>{creature.code}</PixelText>
        <GoldButton label="Scan a friend's code" onPress={() => router.push('/scan')} />
      </Panel>

      <Panel>
        <SectionTitle>Add by code</SectionTitle>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            value={code}
            onChangeText={setCode}
            placeholder="KITO-7F3A or a link"
            autoCapitalize="characters"
            autoCorrect={false}
            placeholderTextColor={colors.muted}
            style={styles.input}
            onSubmitEditing={open}
          />
          <GoldButton kind="plain" label="Go" onPress={open} disabled={!code.trim()} />
        </View>
        {msg ? <PixelText style={{ color: colors.goldLight }}>{msg}</PixelText> : null}
      </Panel>

      <View style={{ gap: 10 }}>
        <SectionTitle>{`Friends${friends?.length ? ` (${friends.length})` : ''}`}</SectionTitle>
        {friends?.length ? (
          friends.map((f) => (
            <Pressable key={f.code} onPress={() => router.push(`/friend/${f.code}`)} style={styles.friend} accessibilityRole="button">
              <View style={styles.thumb}>
                <Creature look={f} zoom={64 / creatureBox(f.stage)} />
              </View>
              <View style={{ flex: 1 }}>
                <PixelText code>{f.code}</PixelText>
                <PixelText style={styles.muted}>{f.stage} · <PixelText style={{ color: tierColors[f.rarity.tier], fontSize: 13 }}>{f.rarity.tierName}</PixelText></PixelText>
              </View>
              <PixelText style={styles.muted}>Visit ▸</PixelText>
            </Pressable>
          ))
        ) : (
          <PixelText style={styles.muted}>No friends saved yet. Open someone’s code or scan their QR, then tap Save.</PixelText>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  small: { fontSize: 14, color: colors.parchment },
  muted: { fontSize: 13, color: colors.muted },
  qr: { alignSelf: 'center', padding: 12, backgroundColor: colors.cream, borderWidth: 3, borderColor: colors.woodDark },
  code: { fontSize: 24, color: colors.parchment, textAlign: 'center', letterSpacing: 2 },
  input: { flex: 1, fontFamily: font.regular, fontSize: 16, color: colors.cream, backgroundColor: colors.woodDark, borderWidth: 2, borderColor: colors.woodLight, padding: 10 },
  friend: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderBottomWidth: 1, borderBottomColor: colors.nightSoft },
  thumb: { width: 64, height: 64, backgroundColor: colors.nightSoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
