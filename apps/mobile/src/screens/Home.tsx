import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Creature, LibraryGame, Me } from '../lib/api';
import { useSession } from '../lib/session';
import { GoldButton, Panel, PixelText } from '../ui/components';
import { CreatureCard } from '../ui/CreatureCard';
import { Egg } from '../ui/Egg';
import { Hatchling } from '../ui/Hatchling';
import { colors } from '../ui/theme';

const LINK_ERRORS: Record<string, string> = {
  cancelled: 'Steam sign-in was cancelled.',
  expired: 'That link expired. Try again.',
  not_verified: "Steam couldn't confirm the sign-in. Try again.",
  linked_elsewhere: 'That Steam account is already linked to another Playling account.',
};

export function Home() {
  const { me, call, refresh, signOut } = useSession();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState<null | 'link' | 'sync' | 'hatch'>(null);
  const [error, setError] = useState<string | null>(null);
  const [hatching, setHatching] = useState<null | 'shake' | 'flash'>(null);
  const [justHatched, setJustHatched] = useState<Creature | null>(null);
  const linkUrl = useRef<string | null>(null);

  const returnTo = Linking.createURL('steam-linked');

  // Prepare the one-time Steam link early, so tapping the button opens the browser at once
  // (mobile browsers block pop-ups that open after a network call).
  const prepareLink = useCallback(async () => {
    linkUrl.current = null;
    try {
      linkUrl.current = (await call<{ url: string }>('/steam/link', { method: 'POST', body: { returnTo } })).url;
    } catch (e) {
      setError((e as Error).message);
    }
  }, [call, returnTo]);
  const needsLink = !!me && !me.steam;
  useEffect(() => {
    if (!needsLink) return;
    let live = true;
    call<{ url: string }>('/steam/link', { method: 'POST', body: { returnTo } })
      .then((r) => { if (live) linkUrl.current = r.url; })
      .catch(() => undefined); // the button retries and shows the error
    return () => { live = false; };
  }, [needsLink, call, returnTo]);

  // Linked but never read (for example the app closed mid-link): read the library once.
  const notSynced = me?.hatchBlock === 'not_synced';
  useEffect(() => {
    if (notSynced) sync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notSynced]);

  if (!me) return null;

  async function sync() {
    setBusy('sync');
    setError(null);
    try {
      await call('/steam/sync', { method: 'POST' });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function linkSteam() {
    if (!linkUrl.current) return prepareLink();
    setBusy('link');
    setError(null);
    try {
      const result = await WebBrowser.openAuthSessionAsync(linkUrl.current, returnTo);
      if (result.type === 'success') {
        const q = Linking.parse(result.url).queryParams ?? {};
        if (q.steam !== 'linked') setError(LINK_ERRORS[String(q.reason)] ?? 'Linking Steam failed. Try again.');
      }
      const fresh = await refresh();
      if (fresh?.steam && !fresh.steam.lastSyncedAt) await sync();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      prepareLink();
    }
  }

  async function hatch() {
    setBusy('hatch');
    setError(null);
    setHatching('shake');
    try {
      const [creature] = await Promise.all([
        call<Creature>('/creature/hatch', { method: 'POST' }),
        new Promise((r) => setTimeout(r, 1800)),
      ]);
      setHatching('flash');
      await new Promise((r) => setTimeout(r, 450));
      setJustHatched(creature);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setHatching(null);
      setBusy(null);
    }
  }

  return (
    <ScrollView style={{ backgroundColor: colors.night }} contentContainerStyle={[styles.page, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32 }]}>
      <View style={styles.topBar}>
        <PixelText bold style={styles.logo}>Playling</PixelText>
        <Pressable onPress={signOut} accessibilityRole="button">
          <PixelText style={styles.link}>Sign out</PixelText>
        </Pressable>
      </View>

      {me.creature ? (
        <CreatureView creature={me.creature} celebrate={justHatched?.id === me.creature.id} />
      ) : (
        <EggView me={me} hatching={hatching} busy={busy} onLink={linkSteam} onSync={sync} onHatch={hatch} />
      )}

      {error ? (
        <View style={styles.error}>
          <PixelText style={{ color: colors.cream }}>{error}</PixelText>
        </View>
      ) : null}

      {me.steam ? <SteamRow me={me} busy={busy === 'sync'} onSync={sync} /> : null}
      {me.steam?.lastSyncedAt && me.library.gamesPlayed ? <GamesList /> : null}
    </ScrollView>
  );
}

function EggView({ me, hatching, busy, onLink, onSync, onHatch }: {
  me: Me;
  hatching: null | 'shake' | 'flash';
  busy: null | 'link' | 'sync' | 'hatch';
  onLink(): void;
  onSync(): void;
  onHatch(): void;
}) {
  const step = me.hatchBlock;
  return (
    <>
      <View style={styles.stage}>
        <Egg shaking={hatching !== null} />
        {hatching === 'flash' ? <View style={styles.flash} /> : null}
      </View>
      <Panel>
        {step === 'no_steam' ? (
          <>
            <PixelText bold style={styles.title}>Your egg is waiting</PixelText>
            <PixelText style={styles.body}>Link Steam and the games you play will decide who hatches.</PixelText>
            <GoldButton label="Link Steam" onPress={onLink} busy={busy === 'link'} />
          </>
        ) : step === 'not_synced' ? (
          <>
            <PixelText bold style={styles.title}>Reading your library</PixelText>
            <GoldButton label="Read my games" onPress={onSync} busy={busy === 'sync'} />
          </>
        ) : step === 'private_profile' ? (
          <>
            <PixelText bold style={styles.title}>Your game details are private</PixelText>
            <PixelText style={styles.body}>
              In Steam, open Profile, Edit Profile, Privacy Settings, and set Game details to Public. Then try again.
            </PixelText>
            <GoldButton label="Try again" onPress={onSync} busy={busy === 'sync'} />
          </>
        ) : step === 'no_started_game' ? (
          <>
            <PixelText bold style={styles.title}>Almost there</PixelText>
            <PixelText style={styles.body}>
              Your egg hatches once you have played a game for 2 hours, or 30 minutes with an achievement.
            </PixelText>
            <GoldButton label="Check again" onPress={onSync} busy={busy === 'sync'} />
          </>
        ) : (
          <>
            <PixelText bold style={styles.title}>{hatching ? 'Something is moving…' : 'Your egg is warm'}</PixelText>
            <PixelText style={styles.body}>
              {me.library.gamesStarted} games played across {me.library.genresPlayed} genres
              {me.library.topGenres.length ? `, mostly ${me.library.topGenres.slice(0, 2).map((g) => g.name).join(' and ')}` : ''}.
            </PixelText>
            <GoldButton label="Hatch" onPress={onHatch} busy={busy === 'hatch'} disabled={!me.canHatch} />
          </>
        )}
      </Panel>
    </>
  );
}

function CreatureView({ creature, celebrate }: { creature: Creature; celebrate: boolean }) {
  const [pop] = useState(() => new Animated.Value(celebrate ? 0.2 : 1));
  useEffect(() => {
    if (celebrate) Animated.spring(pop, { toValue: 1, friction: 4, useNativeDriver: true }).start();
  }, [celebrate, pop]);
  return (
    <>
      {celebrate ? <PixelText bold style={styles.hatched}>A Playling hatched!</PixelText> : null}
      <View style={styles.stage}>
        <Animated.View style={{ transform: [{ scale: pop }] }}>
          <Hatchling creature={creature} />
        </Animated.View>
        <View style={styles.shadow} />
      </View>
      <CreatureCard creature={creature} />
    </>
  );
}

function SteamRow({ me, busy, onSync }: { me: Me; busy: boolean; onSync(): void }) {
  const s = me.steam!;
  return (
    <View style={styles.steamRow}>
      {s.avatarUrl ? <Image source={{ uri: s.avatarUrl }} style={styles.avatar} /> : null}
      <View style={{ flex: 1 }}>
        <PixelText>{s.personaName ?? 'Steam account'}</PixelText>
        <PixelText style={styles.muted}>
          {s.demoLibrary ? 'Demo library (no Steam API key on the server yet)' : s.lastSyncedAt ? `Synced ${new Date(s.lastSyncedAt).toLocaleString()}` : 'Not synced yet'}
        </PixelText>
      </View>
      <GoldButton kind="plain" label="Sync" onPress={onSync} busy={busy} />
    </View>
  );
}

function GamesList() {
  const { call, me } = useSession();
  const [games, setGames] = useState<LibraryGame[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) call<LibraryGame[]>('/steam/library').then(setGames).catch(() => setGames([]));
  }, [open, call, me?.steam?.lastSyncedAt]);
  return (
    <View style={{ gap: 8 }}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button">
        <PixelText style={styles.link}>{open ? '▾' : '▸'} Your games ({me?.library.gamesPlayed})</PixelText>
      </Pressable>
      {open &&
        games?.map((g) => (
          <View key={g.appid} style={styles.game}>
            <View style={{ flex: 1 }}>
              <PixelText numberOfLines={1}>{g.name}</PixelText>
              <PixelText style={styles.muted}>
                {g.genres.map((x) => x.name).join(' + ')} · {g.theme.name}
                {g.endless ? ' · endless' : ''}
              </PixelText>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <PixelText style={styles.muted}>{Math.round(g.playtimeMinutes / 6) / 10} h</PixelText>
              <PixelText style={[styles.muted, { color: g.started ? colors.mint : colors.muted }]}>{g.started ? 'started' : 'not yet'}</PixelText>
            </View>
          </View>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 20, gap: 20, maxWidth: 520, width: '100%', alignSelf: 'center' },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  logo: { fontSize: 26, color: colors.gold },
  link: { color: colors.parchment, fontSize: 15 },
  stage: { height: 230, alignItems: 'center', justifyContent: 'flex-end' },
  shadow: { width: 110, height: 14, borderRadius: 7, backgroundColor: colors.nightSoft, marginTop: -20, zIndex: -1 },
  flash: { position: 'absolute', top: 0, bottom: 0, left: -40, right: -40, backgroundColor: colors.cream, opacity: 0.9 },
  hatched: { textAlign: 'center', fontSize: 22, color: colors.gold, marginBottom: -12 },
  title: { fontSize: 22, color: colors.parchment },
  body: { fontSize: 16, color: colors.cream, lineHeight: 22 },
  error: { backgroundColor: colors.danger, padding: 12, borderWidth: 2, borderColor: '#8C2F39' },
  steamRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 2, borderTopColor: colors.nightSoft, paddingTop: 16 },
  avatar: { width: 40, height: 40, borderWidth: 2, borderColor: colors.woodLight },
  muted: { color: colors.muted, fontSize: 13 },
  game: { flexDirection: 'row', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.nightSoft },
});
