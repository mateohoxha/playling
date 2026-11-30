// The home screen once a Playling has hatched: the island fills the landscape screen like a game world,
// the Playling stands on it, and everything else is one tap away in the HUD.
//
//   top left      portrait badge (mood, progress to the next stage) -> Playling panel
//   right edge    Playling, Items, Games, Friends, Stats -> side panels that slide in from the right
//   bottom left   settings, time of day, zoom, and Decorate (build mode)
//   build mode    hint on top, Done top right, decorations tray along the bottom
import { useCallback, useEffect, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Island, IslandObject, Me } from '../lib/api';
import { useSession } from '../lib/session';
import { GoldButton, Panel, PixelText, SectionTitle } from '../ui/components';
import { Creature, creatureBox, useHop } from '../ui/Creature';
import { PHASES, PHASE_LABEL, usePhase, type Phase } from '../ui/fx';
import { GamesList } from '../ui/GamesList';
import { HudButton, HudChip, PortraitBadge, SidePanel, Toast } from '../ui/hud';
import { freeSpot, IslandView, type Actor } from '../ui/IslandView';
import { NineSlice } from '../ui/NineSlice';
import { colors } from '../ui/theme';
import { FriendsTab } from './FriendsTab';
import { DecorTray, SelectedCard, StatsSheet, type Mode } from './IslandSheets';
import { EvolutionModal, ItemsSheet, PlaylingSheet } from './PlaylingSheets';

type PanelId = 'playling' | 'items' | 'games' | 'friends' | 'stats' | 'settings';
const PANELS: { id: Exclude<PanelId, 'settings'>; label: string; title: string; icon: string }[] = [
  { id: 'playling', label: 'Playling', title: 'Your Playling', icon: 'tab_creature' },
  { id: 'items', label: 'Items', title: 'Items', icon: 'gift' },
  { id: 'games', label: 'Games', title: 'Games', icon: 'tab_games' },
  { id: 'friends', label: 'Friends', title: 'Friends', icon: 'tab_friends' },
  { id: 'stats', label: 'Stats', title: 'Stats', icon: 'star' },
];
const STAGE_NAME: Record<string, string> = { hatchling: 'Hatchling', juvenile: 'Juvenile', adult: 'Adult' };
/** Each stage's canvas in art pixels: on the island the Playling is drawn at the island's own scale. */
const CANVAS: Record<string, number> = { hatchling: 64, juvenile: 80, adult: 128 };
/** On the island the Playling is drawn at the island's scale, but never smaller than 56 dp, so it stays the star. */
export const actorPx = (stage: string, k: number) => Math.max(CANVAS[stage] * k, 56);
const ZOOMS = [1, 2, 3];
/** HUD column: 52 dp buttons with a label under each (64 dp wide with the label). */
const BUTTON = 64;

export function Game({ me, celebrate, error, syncBusy, onSync, onSignOut, onChanged }: {
  me: Me;
  celebrate: boolean;
  error: string | null;
  syncBusy: boolean;
  onSync(): void;
  onSignOut(): void;
  onChanged(): void;
}) {
  const creature = me.creature!;
  const growth = me.growth!;
  const { call } = useSession();
  const insets = useSafeAreaInsets();
  const viewport = useWindowDimensions();

  const [panel, setPanel] = useState<PanelId | null>(null);
  const [zoom, setZoom] = useState(1);
  const [timeOverride, setTimeOverride] = useState<Phase | null>(null);
  const phase = usePhase(timeOverride);
  const cycleTime = () => setTimeOverride((t) => (t === null ? PHASES[0] : PHASES.indexOf(t) === PHASES.length - 1 ? null : PHASES[PHASES.indexOf(t) + 1]));

  // Island state and build mode.
  const [island, setIsland] = useState<Island | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: 'view' });
  const [selected, setSelected] = useState<IslandObject | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const finishesKey = growth.evolution.finishes + growth.landmarks.filter((l) => l.corner).length;
  const load = useCallback(() => call<Island>('/island').then(setIsland).catch((e) => setMsg((e as Error).message)), [call]);
  useEffect(() => {
    load();
  }, [load, finishesKey]);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 3500);
    return () => clearTimeout(t);
  }, [msg]);

  async function run(fn: () => Promise<Island>, done?: string) {
    setBusy(true);
    setMsg(null);
    try {
      setIsland(await fn());
      if (done) setMsg(done);
      return true;
    } catch (e) {
      setMsg((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  // Petting: a hop, the happy face and a line of speech. A sleepy Playling wakes up for this visit.
  const [awake, setAwake] = useState(false);
  const [happy, setHappy] = useState(celebrate);
  const [talking, setTalking] = useState(celebrate);
  const [hello, setHello] = useState(celebrate); // the first line after hatching
  const { style: hopStyle, hop } = useHop();
  const mood = awake && growth.mood.id === 'sleepy' ? 'content' : growth.mood.id;
  const line = hello ? 'Hello! I just hatched!' : awake && growth.mood.id === 'sleepy' ? 'Oh! Hi! I was having the nicest nap.' : growth.mood.line;
  useEffect(() => {
    if (!happy) return;
    const t = setTimeout(() => setHappy(false), 2600);
    return () => clearTimeout(t);
  }, [happy]);
  useEffect(() => {
    if (!talking) return;
    const t = setTimeout(() => { setTalking(false); setHello(false); }, 4000);
    return () => clearTimeout(t);
  }, [talking]);
  const pet = () => {
    hop();
    setHappy(true);
    setTalking(true);
    if (growth.mood.id === 'sleepy') setAwake(true);
  };

  const editing = mode.kind !== 'view';
  const evolved = growth.stage !== 'egg' && growth.stage !== growth.stageSeen && !celebrate;

  const spot = island ? freeSpot(island.size, island.window, island.objects) : null;
  const actor: Actor | null = spot && !editing ? {
    ...spot,
    size: (k) => ({ width: actorPx(creature.stage, k), height: actorPx(creature.stage, k) }),
    render: (k) => (
      <Pressable onPress={pet} accessibilityRole="button" accessibilityLabel={mood === 'sleepy' ? 'Wake your Playling' : 'Pet your Playling'} hitSlop={12}>
        <Animated.View style={hopStyle}>
          <Creature look={creature} mood={mood} happy={happy} zoom={actorPx(creature.stage, k) / creatureBox(creature.stage)} />
        </Animated.View>
      </Pressable>
    ),
    overlay: talking ? <Speech text={line} /> : null,
  } : null;

  const onTile = async (x: number, y: number) => {
    if (mode.kind === 'place') {
      if (await run(() => call<Island>('/island/objects', { method: 'POST', body: { ref: mode.ref, x, y } }))) setMode({ kind: 'edit' });
    } else if (mode.kind === 'move') {
      if (await run(() => call<Island>(`/island/objects/${mode.id}`, { method: 'PATCH', body: { x, y } }))) {
        setMode({ kind: 'edit' });
        setSelected(null);
      }
    } else {
      setSelected(null);
    }
  };
  const onObject = (o: IslandObject) => {
    if (mode.kind === 'move' || mode.kind === 'place') return;
    setSelected(o);
  };
  const hint =
    mode.kind === 'place' ? `Tap a free spot for the ${island?.catalog.find((c) => c.id === mode.ref)?.name}.`
    : mode.kind === 'move' ? `Tap where the ${selected?.name} should go.`
    : mode.kind === 'edit' ? 'Tap something to move it, or pick a decoration below.'
    : null;

  // The evolution bar in the badge: the average of the next stage's requirements.
  const e = growth.evolution;
  const reqs = e.next ? [[e.finishes, e.next.finishes], [e.genresPlayed, e.next.genresPlayed], ...(e.next.finishesAfterHatch ? [[e.finishesAfterHatch, e.next.finishesAfterHatch]] : [])] : [];
  const progress = e.next ? reqs.reduce((s, [h, n]) => s + Math.min(1, n ? h / n : 1), 0) / reqs.length : 1;

  const edge = { top: Math.max(insets.top, 10), bottom: Math.max(insets.bottom, 10), left: Math.max(insets.left, 12), right: Math.max(insets.right, 12) };
  const trayH = 112;
  const inset = editing
    ? { top: 56, bottom: trayH + edge.bottom + 6, left: edge.left, right: edge.right }
    : { top: 6, bottom: 6, left: edge.left + 8, right: edge.right + BUTTON + 8 };
  const current = PANELS.find((p) => p.id === panel);

  return (
    <View style={{ flex: 1 }}>
      {island ? (
        <IslandView
          size={island.size}
          window={island.window}
          objects={island.objects}
          groundUrl={island.groundUrl}
          viewport={viewport}
          zoom={zoom}
          phase={phase}
          editing={editing}
          selectedId={selected?.id}
          onTile={onTile}
          onObject={mode.kind === 'edit' ? onObject : undefined}
          actor={actor}
          inset={inset}
        />
      ) : (
        <View style={styles.loading}><PixelText style={{ color: colors.parchment }}>Rowing out to your island…</PixelText></View>
      )}

      {!editing ? (
        <>
          <View style={[styles.abs, { top: edge.top, left: edge.left }]}>
            <PortraitBadge
              portrait={<Creature look={creature} mood={mood} zoom={60 / creatureBox(creature.stage)} />}
              code={creature.code}
              subtitle={`${STAGE_NAME[creature.stage]} · ${mood}`}
              progress={progress}
              progressLabel={e.next ? `Next: ${STAGE_NAME[e.next.stage]}` : 'Fully grown'}
              onPress={() => setPanel('playling')}
            />
          </View>

          <View style={[styles.column, { right: edge.right }]}>
            {PANELS.map((p) => (
              <HudButton key={p.id} icon={p.icon} label={p.label} active={panel === p.id} onPress={() => setPanel(p.id)} />
            ))}
          </View>

          <View style={[styles.abs, styles.toolbar, { left: edge.left, bottom: edge.bottom }]}>
            <HudChip icon="settings" label="Settings" onPress={() => setPanel('settings')} />
            <HudChip icon="time" text={PHASE_LABEL[timeOverride ?? 'auto']} on={!!timeOverride} label={`Time of day: ${PHASE_LABEL[timeOverride ?? 'auto']}`} onPress={cycleTime} />
            <HudChip icon="search" text={`${zoom}x`} on={zoom > 1} label={`Zoom ${zoom}x`} onPress={() => setZoom(ZOOMS[(ZOOMS.indexOf(zoom) + 1) % ZOOMS.length])} />
            <HudChip icon="build" text="Decorate" on label="Decorate the island" onPress={() => { setMode({ kind: 'edit' }); setSelected(null); setMsg(null); setPanel(null); if (zoom === 1) setZoom(2); }} />
          </View>
        </>
      ) : (
        <>
          {hint ? <Toast text={hint} tone="hint" style={[styles.abs, styles.hint, { top: edge.top }]} /> : null}
          <View style={[styles.abs, styles.toolbar, { top: edge.top, right: edge.right }]}>
            <HudChip icon="search" text={`${zoom}x`} on={zoom > 1} label={`Zoom ${zoom}x`} onPress={() => setZoom(ZOOMS[(ZOOMS.indexOf(zoom) + 1) % ZOOMS.length])} />
            <HudChip icon="check" text="Done" on label="Done decorating" onPress={() => { setMode({ kind: 'view' }); setSelected(null); setMsg(null); }} />
          </View>
          {selected && mode.kind === 'edit' ? (
            <View style={[styles.abs, { top: edge.top + 54, left: edge.left }]}>
              <SelectedCard
                selected={selected}
                busy={busy}
                onMove={() => setMode({ kind: 'move', id: selected.id })}
                onRemove={async () => { if (await run(() => call<Island>(`/island/objects/${selected.id}`, { method: 'DELETE' }))) setSelected(null); }}
                onClose={() => setSelected(null)}
              />
            </View>
          ) : null}
          {island ? (
            <View style={[styles.abs, { left: edge.left, right: edge.right, bottom: edge.bottom, height: trayH }]}>
              <DecorTray island={island} placing={mode.kind === 'place' ? mode.ref : null} onPick={(ref) => { setSelected(null); setMode({ kind: 'place', ref }); }} />
            </View>
          ) : null}
        </>
      )}

      {msg || error ? <Toast text={(error ?? msg)!} tone={error ? 'error' : 'info'} style={[styles.abs, styles.hint, { top: editing ? edge.top + 48 : edge.top }]} /> : null}

      {current ? (
        <SidePanel title={current.title} icon={current.icon} wide={current.id === 'friends' || current.id === 'games'} onClose={() => setPanel(null)}>
          {current.id === 'playling' ? <PlaylingSheet me={me} happy={happy} onPet={pet} />
            : current.id === 'items' ? <ItemsSheet me={me} onChanged={onChanged} />
            : current.id === 'games' ? <GamesList onChanged={onChanged} startOpen />
            : current.id === 'friends' ? <FriendsTab me={me} />
            : <StatsSheet me={me} island={island} onWildcard={(theme) => run(() => call<Island>('/island/wildcards', { method: 'POST', body: { theme } }), 'Wildcard credit added.')} />}
        </SidePanel>
      ) : panel === 'settings' ? (
        <SidePanel title="Settings" icon="settings" onClose={() => setPanel(null)}>
          <Settings me={me} syncBusy={syncBusy} onSync={onSync} onSignOut={onSignOut} />
        </SidePanel>
      ) : null}

      {evolved ? <EvolutionModal me={me} onClose={async () => { await call('/creature/evolution/seen', { method: 'POST' }); onChanged(); }} /> : null}
    </View>
  );
}

/** A speech bubble over the Playling's head. */
function Speech({ text }: { text: string }) {
  return (
    <NineSlice name="panel_parchment" style={{ maxWidth: 260, marginBottom: 4 }}>
      <PixelText style={styles.speech}>{text}</PixelText>
    </NineSlice>
  );
}

function Settings({ me, syncBusy, onSync, onSignOut }: { me: Me; syncBusy: boolean; onSync(): void; onSignOut(): void }) {
  const s = me.steam;
  return (
    <>
      <Panel>
        <SectionTitle>Steam</SectionTitle>
        {s ? (
          <View style={styles.steamRow}>
            {s.avatarUrl ? <Image source={{ uri: s.avatarUrl }} style={styles.avatar} /> : null}
            <View style={{ flex: 1 }}>
              <PixelText>{s.personaName ?? 'Steam account'}</PixelText>
              <PixelText style={styles.muted}>
                {s.demoLibrary ? 'Demo library (no Steam API key on the server yet)' : s.lastSyncedAt ? `Synced ${new Date(s.lastSyncedAt).toLocaleString()}` : 'Not synced yet'}
              </PixelText>
            </View>
            <GoldButton kind="plain" label="Sync" onPress={onSync} busy={syncBusy} />
          </View>
        ) : (
          <PixelText style={styles.muted}>No Steam account linked. Games added by hand still grow your Playling.</PixelText>
        )}
      </Panel>
      <Panel>
        <SectionTitle>Account</SectionTitle>
        <PixelText style={styles.muted}>{me.user.email}</PixelText>
        <GoldButton kind="danger" label="Sign out" onPress={onSignOut} />
      </Panel>
    </>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  column: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center', gap: 4 },
  toolbar: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  hint: { alignSelf: 'center', left: 0, right: 0, alignItems: 'center' },
  speech: { color: colors.woodDark, fontSize: 14, textAlign: 'center' },
  steamRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 40, height: 40, borderWidth: 2, borderColor: colors.woodLight },
  muted: { color: colors.muted, fontSize: 13 },
});
