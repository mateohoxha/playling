import * as Linking from 'expo-linking';
import { feel } from '../lib/sound';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useScreenInsets } from '../lib/screenInsets';
import type { Creature, Me, SyncEarned, SyncResponse } from '../lib/api';
import { useSession } from '../lib/session';
import { GoldButton, Panel, PixelText } from '../ui/components';
import { Egg } from '../ui/Egg';
import { GamesList, ManualGameForm } from '../ui/GamesList';
import { colors } from '../ui/theme';
import { Game } from './Game';
import { Art } from '../ui/Art';

// Once per app open: pick up new playtime and finishes from Steam.
let syncedThisOpen = false;

const LINK_ERRORS: Record<string, string> = {
  cancelled: 'Steam sign-in was cancelled.',
  expired: 'That link expired. Try again.',
  not_verified: "Steam couldn't confirm the sign-in. Try again.",
  linked_elsewhere: 'That Steam account is already linked to another Playling account.',
};

export function Home() {
  const { me, call, refresh, signOut } = useSession();
  const insets = useScreenInsets();
  const [busy, setBusy] = useState<null | 'link' | 'sync' | 'hatch'>(null);
  const [error, setError] = useState<string | null>(null);
  const [hatching, setHatching] = useState<null | 'shake' | 'flash'>(null);
  const [justHatched, setJustHatched] = useState<Creature | null>(null);
  const [earned, setEarned] = useState<SyncEarned | null>(null);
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

  // Quietly re-read Steam on open, so new playtime and finishes show up.
  const synced = !!me?.steam?.lastSyncedAt;
  useEffect(() => {
    if (!synced || syncedThisOpen) return;
    syncedThisOpen = true;
    call<SyncResponse>('/steam/sync', { method: 'POST' }).then((r) => { if (r.earned && Object.keys(r.earned.total).length) setEarned(r.earned); return refresh(); }).catch(() => undefined);
  }, [synced, call, refresh]);

  if (!me) return null;

  // Materials a sync added: Game shows them in a popup once the Playling has hatched.
  function gotEarned(r: SyncResponse) {
    if (r.earned && Object.keys(r.earned.total).length) setEarned(r.earned);
  }

  async function sync() {
    setBusy('sync');
    setError(null);
    try {
      gotEarned(await call<SyncResponse>('/steam/sync', { method: 'POST' }));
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
      feel('hatch', 'success');
      await new Promise((r) => setTimeout(r, 450));
      setJustHatched(creature);
      await refresh();
    } catch (e) {
      feel('nope', 'warning');
      setError((e as Error).message);
    } finally {
      setHatching(null);
      setBusy(null);
    }
  }

  const hatched = !!me.creature && !!me.growth;
  if (hatched) {
    return (
      <Game
        me={me}
        celebrate={justHatched?.id === me.creature!.id}
        error={error}
        syncBusy={busy === 'sync'}
        onSync={sync}
        onSignOut={signOut}
        onChanged={refresh}
        earned={earned}
        onEarnedSeen={() => setEarned(null)}
      />
    );
  }

  // Before hatching: the egg on the left, what to do next on the right.
  return (
    <View style={[styles.eggPage, { paddingLeft: Math.max(insets.left, 20), paddingRight: Math.max(insets.right, 20) }]}>
      <View style={styles.eggSide}>
        <PixelText bold style={styles.logo}>Playling</PixelText>
        <View style={styles.stage}>
          <Egg shaking={hatching !== null} />
          {hatching === 'flash' ? <View style={styles.flash} /> : null}
        </View>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.eggPanel, { paddingTop: Math.max(insets.top, 16), paddingBottom: Math.max(insets.bottom, 16) }]}>
        {error ? (
          <View style={styles.error}>
            <PixelText style={{ color: colors.cream }}>{error}</PixelText>
          </View>
        ) : null}
        <EggView me={me} busy={busy} hatching={hatching} onLink={linkSteam} onSync={sync} onHatch={hatch} onChanged={refresh} />
        {me.steam ? <SteamRow me={me} busy={busy === 'sync'} onSync={sync} /> : null}
        {me.steam?.lastSyncedAt && me.library.gamesPlayed ? <GamesList onChanged={refresh} /> : null}
        <Pressable onPress={signOut} accessibilityRole="button" style={{ alignSelf: 'flex-end' }}>
          <PixelText style={styles.link}>Sign out</PixelText>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function EggView({ me, hatching, busy, onLink, onSync, onHatch, onChanged }: {
  me: Me;
  hatching: null | 'shake' | 'flash';
  busy: null | 'link' | 'sync' | 'hatch';
  onLink(): void;
  onSync(): void;
  onHatch(): void;
  onChanged(): void;
}) {
  const step = me.hatchBlock;
  const [manual, setManual] = useState(false);
  return (
    <>
      <Panel>
        {step === 'no_steam' ? (
          <>
            <PixelText bold style={styles.title}>Your egg is waiting</PixelText>
            <PixelText style={styles.body}>Link Steam and the games you play will decide who hatches.</PixelText>
            <GoldButton label="Link Steam" onPress={onLink} busy={busy === 'link'} />
            <Pressable onPress={() => setManual((m) => !m)} accessibilityRole="button">
              <PixelText style={styles.link}>{manual ? 'Never mind' : 'No Steam? Add 3 games by hand instead'}</PixelText>
            </Pressable>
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
      {manual && step === 'no_steam' ? <ManualGameForm onDone={onChanged} /> : null}
    </>
  );
}

function SteamRow({ me, busy, onSync }: { me: Me; busy: boolean; onSync(): void }) {
  const s = me.steam!;
  return (
    <View style={styles.steamRow}>
      {s.avatarUrl ? <Art source={{ uri: s.avatarUrl }} style={styles.avatar} /> : null}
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

const styles = StyleSheet.create({
  eggPage: { flex: 1, flexDirection: 'row', gap: 24 },
  eggSide: { flex: 0.8, alignItems: 'center', justifyContent: 'center', gap: 8 },
  eggPanel: { flexGrow: 1, justifyContent: 'center', gap: 16, maxWidth: 520, width: '100%', alignSelf: 'center' },
  logo: { fontSize: 26, color: colors.gold },
  link: { color: colors.parchment, fontSize: 15 },
  stage: { height: 200, alignItems: 'center', justifyContent: 'flex-end' },
  flash: { position: 'absolute', top: -40, bottom: -40, left: -60, right: -60, backgroundColor: colors.cream, opacity: 0.9 },
  title: { fontSize: 22, color: colors.parchment },
  body: { fontSize: 16, color: colors.cream, lineHeight: 22 },
  error: { backgroundColor: colors.danger, padding: 12, borderWidth: 2, borderColor: '#8C2F39' },
  steamRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 2, borderTopColor: colors.nightSoft, paddingTop: 16 },
  avatar: { width: 40, height: 40, borderWidth: 2, borderColor: colors.woodLight },
  muted: { color: colors.muted, fontSize: 13 },
});
