// The player's games with their finish status: "I finished it" for Steam games, a finish toggle and hours for manual ones.
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import * as World from '../../assets/sprites/world';
import { GENRE_MATERIAL, GENRES, LANDMARK, landmarkArt, MATERIAL_NAMES, THEMES, type LibraryGame } from '../lib/api';
import { useSession } from '../lib/session';
import { Chip, GoldButton, Panel, PixelText, Field } from './components';
import { Icon } from './NineSlice';
import { colors, font } from './theme';
import { Art } from './Art';

const hours = (m: number) => `${Math.round(m / 6) / 10} h`;
const SOURCE: Record<string, string> = {
  steam_verified_finish: 'credits achievement',
  steam_likely_finish: 'achievements',
  steam_claimed_finish: 'you said so',
  manual_finish: 'added by hand',
};

export function GamesList({ onChanged, startOpen = false }: { onChanged(): void; startOpen?: boolean }) {
  const { call, me } = useSession();
  const [games, setGames] = useState<LibraryGame[] | null>(null);
  const [open, setOpen] = useState(startOpen);
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(() => call<LibraryGame[]>('/games').then(setGames).catch(() => setGames([])), [call]);
  useEffect(() => {
    load();
  }, [load, me?.steam?.lastSyncedAt, me?.growth?.evolution.finishes]);

  async function act(g: LibraryGame, path: string, method: string, body?: unknown) {
    setBusy(g.appid);
    setMsg(null);
    try {
      const updated = await call<LibraryGame>(path, { method, body });
      if (updated?.status === 'pending' && updated.pending?.reason === 'playtime') {
        setMsg(`I'll celebrate ${g.name} when your playtime catches up (${hours(updated.pending.minutesNeeded ?? 0)} to go).`);
      } else if (updated?.status === 'pending') {
        setMsg(`${g.name} will count soon: at most 3 games added by hand finish each week.`);
      } else if (updated?.status === 'finished') {
        setMsg(`${g.name} finished! 🎉`);
      }
      await load();
      onChanged();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const count = games ? ` (${games.length})` : '';
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button">
          <PixelText style={styles.link}>{open ? '▾' : '▸'} Your games{count}</PixelText>
        </Pressable>
        <Pressable onPress={() => setAdding((a) => !a)} accessibilityRole="button">
          <PixelText style={styles.link}>{adding ? 'Cancel' : '+ Add by hand'}</PixelText>
        </Pressable>
      </View>
      {adding ? <ManualGameForm onDone={() => { setAdding(false); setOpen(true); load(); onChanged(); }} /> : null}
      {msg ? <PixelText style={styles.msg}>{msg}</PixelText> : null}
      {open &&
        games?.map((g) => (
          <View key={g.appid} style={styles.game}>
            <View style={{ flex: 1, gap: 2 }}>
              <PixelText numberOfLines={1}>{g.name}</PixelText>
              <PixelText style={styles.muted}>
                {g.genres.map((x) => x.name).join(' + ')} · {g.theme.name} · {hours(g.playtimeMinutes)}
                {g.manual ? ' · by hand' : ''}
              </PixelText>
              <Gives g={g} />
              {g.endless ? (
                <PixelText style={styles.muted}>
                  Endless: {g.milestones.map((m) => `${m.reached ? '★' : '☆'}${m.hours}h`).join(' ')}
                </PixelText>
              ) : null}
            </View>
            <View style={{ alignItems: 'flex-end', justifyContent: 'center' }}>
              {g.status === 'finished' ? (
                <PixelText style={[styles.status, { color: g.credits?.gilded ? colors.goldLight : colors.mint }]}>
                  {g.credits?.gilded ? 'Finished ✦' : 'Finished'}
                  {g.credits ? `\n${g.credits.name}\n${g.credits.percent}% of players` : g.finishSource ? `\n${SOURCE[g.finishSource] ?? ''}` : ''}
                </PixelText>
              ) : g.status === 'pending' ? (
                <PixelText style={[styles.status, { color: colors.goldLight }]}>Waiting{g.pending?.minutesNeeded ? `\n${hours(g.pending.minutesNeeded)} to go` : ''}</PixelText>
              ) : g.status === 'can_claim' ? (
                <GoldButton
                  kind="plain"
                  label="I finished it"
                  busy={busy === g.appid}
                  onPress={() => (g.manual ? act(g, `/games/manual/${g.appid.slice(2)}`, 'PATCH', { finished: true }) : act(g, `/games/${g.appid}/finish`, 'POST'))}
                />
              ) : g.status === 'not_started' ? (
                <PixelText style={styles.status}>Not started</PixelText>
              ) : null}
            </View>
          </View>
        ))}
    </View>
  );
}

export function ManualGameForm({ onDone }: { onDone(): void }) {
  const { call } = useSession();
  const [name, setName] = useState('');
  const [genres, setGenres] = useState<string[]>([]);
  const [theme, setTheme] = useState('wildcard');
  const [h, setH] = useState('');
  const [finished, setFinished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: string) => setGenres((g) => (g.includes(id) ? g.filter((x) => x !== id) : g.length < 2 ? [...g, id] : [g[1], id]));
  async function save() {
    setBusy(true);
    setError(null);
    try {
      await call('/games/manual', { method: 'POST', body: { name: name.trim(), genres, theme, hours: Number(h) || 0, finished } });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel>
      <PixelText bold style={{ fontSize: 18, color: colors.parchment }}>Add a game by hand</PixelText>
      <PixelText style={styles.small}>For console games or other stores. Hand-added games count fully for unlocks and give half the points.</PixelText>
      <Field value={name} onChangeText={setName} placeholder="Game name" placeholderTextColor={colors.muted} style={styles.input} />
      <PixelText style={styles.small}>How does it play? (pick 1 or 2)</PixelText>
      <View style={styles.chips}>{GENRES.map((g) => <Chip key={g.id} label={g.name} on={genres.includes(g.id)} onPress={() => toggle(g.id)} />)}</View>
      <PixelText style={styles.small}>What does it look like?</PixelText>
      <View style={styles.chips}>{THEMES.map((t) => <Chip key={t.id} label={t.name} on={theme === t.id} onPress={() => setTheme(t.id)} />)}</View>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Field value={h} onChangeText={setH} placeholder="Hours" keyboardType="number-pad" placeholderTextColor={colors.muted} style={[styles.input, { flex: 1 }]} />
        <Chip label={finished ? '✓ Finished' : 'Finished?'} on={finished} onPress={() => setFinished((f) => !f)} />
      </View>
      {error ? <PixelText style={{ color: colors.cream, backgroundColor: colors.danger, padding: 8 }}>{error}</PixelText> : null}
      <GoldButton label="Add game" onPress={save} busy={busy} disabled={!name.trim() || !genres.length} />
    </Panel>
  );
}

/** What playing this game builds: its genres' materials and its theme's landmark. */
function Gives({ g }: { g: LibraryGame }) {
  const landmark = LANDMARK[g.theme.id];
  return (
    <View style={styles.gives} accessibilityLabel={`Gives ${g.genres.map((x) => MATERIAL_NAMES[GENRE_MATERIAL[x.id]]).join(' and ')}${landmark ? `, builds the ${landmark}` : ', a wildcard landmark credit'}`}>
      {g.genres.map((x) => (
        <View key={x.id} style={styles.give}>
          <Icon name={`mat_${GENRE_MATERIAL[x.id]}`} size={18} />
          <PixelText style={styles.giveText}>{MATERIAL_NAMES[GENRE_MATERIAL[x.id]]}</PixelText>
        </View>
      ))}
      <View style={styles.give}>
        {landmark && World.art[landmarkArt(g.theme.id)] ? <Art source={World.art[landmarkArt(g.theme.id)].src} style={{ width: 24, height: 24 }} resizeMode="contain" /> : <Icon name="star" size={18} />}
        <PixelText style={styles.giveText}>{landmark ?? 'Wildcard credit'}</PixelText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  gives: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 2 },
  give: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  giveText: { color: colors.parchment, fontSize: 13 },
  link: { color: colors.parchment, fontSize: 15 },
  muted: { color: colors.muted, fontSize: 13 },
  small: { color: colors.parchment, fontSize: 14 },
  status: { color: colors.muted, fontSize: 13, textAlign: 'right' },
  msg: { color: colors.goldLight, fontSize: 14 },
  game: { flexDirection: 'row', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.nightSoft },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  input: { fontFamily: font.regular, fontSize: 16, color: colors.cream, backgroundColor: colors.woodDark, borderWidth: 2, borderColor: colors.woodLight, padding: 10 },
});
