// The home screen once a Playling has hatched: the island fills the landscape screen like a game world,
// the Playling stands on it, and everything else is one tap away in the HUD.
//
//   top left      portrait badge (mood, progress to the next stage) -> Playling panel
//   right edge    Playling, Items, Games, Friends, Stats -> side panels that slide in from the right
//   bottom left   settings, time of day and Decorate (build mode); pinch to zoom, drag to pan
//   build mode    hint on top, Done top right, decorations tray along the bottom (tip the first time)
//   after a sync  the materials each game earned, flying into the Decorate button
import { useCallback, useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, useWindowDimensions, type LayoutRectangle } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import type { Island, IslandObject, Me, SyncEarned } from '../lib/api';
import { getFlag, setFlag } from '../lib/flags';
import { useSession } from '../lib/session';
import { GoldButton, Panel, PixelText, SectionTitle } from '../ui/components';
import { Creature, creatureBox, useHop } from '../ui/Creature';
import { PHASES, PHASE_LABEL, usePhase, type Phase } from '../ui/fx';
import { GamesList } from '../ui/GamesList';
import { HudButton, HudChip, PortraitBadge, SidePanel, Toast, useHudEdges } from '../ui/hud';
import { freeSpot, IslandView, type Actor } from '../ui/IslandView';
import { NineSlice } from '../ui/NineSlice';
import { colors } from '../ui/theme';
import { FriendsTab } from './FriendsTab';
import { DecorTray, RemoveBubble, StatsSheet, TRAY_HEIGHT, type Mode } from './IslandSheets';
import { EarnedPopup, FlyingMaterials, LandmarkPopup, MaterialsTip } from './MaterialPopups';
import { EvolutionModal, ItemsSheet, PlaylingSheet } from './PlaylingSheets';
import { Art } from '../ui/Art';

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
/**
 * On the island the Playling is drawn at the island's scale, boosted so it is at least 42 dp with the
 * whole island in view (k1 is the scale at zoom 1). It grows with the zoom like everything else.
 */
export const actorPx = (stage: string, k: number, k1: number) => CANVAS[stage] * k * Math.max(1, 42 / (CANVAS[stage] * k1));
/** HUD column width: 52 dp buttons with a label under each. */
const BUTTON = 52;
/** The bottom-left toolbar's height (44 dp chips). */
const TOOLBAR_H = 44;

export function Game({ me, celebrate, error, syncBusy, onSync, onSignOut, onChanged, earned, onEarnedSeen }: {
  me: Me;
  celebrate: boolean;
  error: string | null;
  syncBusy: boolean;
  onSync(): void;
  onSignOut(): void;
  onChanged(): void;
  /** Materials the last Steam sync added, until the player collects them. */
  earned: SyncEarned | null;
  onEarnedSeen(): void;
}) {
  const creature = me.creature!;
  const growth = me.growth!;
  const { call } = useSession();
  const viewport = useWindowDimensions();

  const [panel, setPanel] = useState<PanelId | null>(null);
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

  // Materials from a sync: the popup, then the icons fly into the Decorate button and it bumps.
  const [flying, setFlying] = useState<string[] | null>(null);
  const [decorateBox, setDecorateBox] = useState<LayoutRectangle | null>(null);
  const bump = useSharedValue(1);
  const bumpStyle = useAnimatedStyle(() => ({ transform: [{ scale: bump.value }] }));
  const collect = () => {
    setFlying(Object.keys(earned?.total ?? {}).slice(0, 8));
    load();
  };

  // The first time the tray opens: where materials come from.
  const [tip, setTip] = useState(false);
  const [trayTab, setTrayTab] = useState<string | null>(null);
  const startDecorating = (place?: string) => {
    setMode(place ? { kind: 'place', ref: place, landmark: true } : { kind: 'edit' }); setSelected(null); setMsg(null); setPanel(null);
    setTrayTab(place ? 'landmarks' : null);
    if (!place) getFlag('materials_tip').then((seen) => { if (!seen) setTip(true); });
  };

  // A newly built landmark: show it once, then it waits in the tray until the player places it.
  const [newLandmark, setNewLandmark] = useState<Island['landmarkTray'][number] | null>(null);
  const trayKey = island?.landmarkTray.map((l) => l.theme).join(',') ?? '';
  useEffect(() => {
    let live = true;
    (async () => {
      for (const l of island?.landmarkTray ?? []) {
        if (!(await getFlag(`landmark_${l.theme}`))) { if (live) setNewLandmark(l); return; }
      }
      if (live) setNewLandmark(null);
    })();
    return () => { live = false; };
    // Re-check only when the set of waiting landmarks changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trayKey]);
  const seenLandmark = (place: boolean) => {
    if (!newLandmark) return;
    setFlag(`landmark_${newLandmark.theme}`);
    setNewLandmark(null);
    if (place) startDecorating(newLandmark.theme);
  };
  const closeTip = () => { setTip(false); setFlag('materials_tip'); };

  const editing = mode.kind !== 'view';
  const evolved = growth.stage !== 'egg' && growth.stage !== growth.stageSeen && !celebrate;

  const spot = island ? freeSpot(island.size, island.window, island.objects) : null;
  const actor: Actor | null = spot && !editing ? {
    ...spot,
    size: (k, k1) => ({ width: actorPx(creature.stage, k, k1), height: actorPx(creature.stage, k, k1) }),
    render: (k, k1) => (
      <Pressable onPress={pet} accessibilityRole="button" accessibilityLabel={mood === 'sleepy' ? 'Wake your Playling' : 'Pet your Playling'} hitSlop={12}>
        <Animated.View style={hopStyle}>
          <Creature look={creature} mood={mood} happy={happy} zoom={actorPx(creature.stage, k, k1) / creatureBox(creature.stage)} />
        </Animated.View>
      </Pressable>
    ),
    overlay: talking ? <Speech text={line} /> : null,
  } : null;

  const onTile = async (x: number, y: number) => {
    if (mode.kind === 'place') {
      const body = { kind: mode.landmark ? 'landmark' : 'decoration', ref: mode.ref, x, y };
      if (await run(() => call<Island>('/island/objects', { method: 'POST', body }), mode.landmark ? `${island?.landmarkTray.find((l) => l.theme === mode.ref)?.name} is on your island!` : undefined)) setMode({ kind: 'edit' });
    } else {
      setSelected(null);
    }
  };
  const onObject = (o: IslandObject) => {
    if (mode.kind === 'place') return;
    setSelected((cur) => (cur?.id === o.id ? null : o));
  };
  // Hold an object and drag it: it lands where you let go.
  const onMoveObject = (o: IslandObject, x: number, y: number) => {
    setSelected(null);
    return run(() => call<Island>(`/island/objects/${o.id}`, { method: 'PATCH', body: { x, y } }));
  };
  const hint =
    mode.kind === 'place' ? `Tap a free spot for the ${mode.landmark ? island?.landmarkTray.find((l) => l.theme === mode.ref)?.name : island?.catalog.find((c) => c.id === mode.ref)?.name}.`
    : mode.kind === 'edit' ? 'Hold and drag to move. Tap to remove.'
    : null;

  // The evolution bar in the badge: the average of the next stage's requirements.
  const e = growth.evolution;
  const reqs = e.next ? [[e.finishes, e.next.finishes], [e.genresPlayed, e.next.genresPlayed], ...(e.next.finishesAfterHatch ? [[e.finishesAfterHatch, e.next.finishesAfterHatch]] : [])] : [];
  const progress = e.next ? reqs.reduce((s, [h, n]) => s + Math.min(1, n ? h / n : 1), 0) / reqs.length : 1;

  const edge = useHudEdges();
  const trayH = TRAY_HEIGHT;
  // Build mode keeps the island view's scale (fitInset) and only moves the edges it pans within, so
  // the island stays as close as it was and can be dragged out from under the hint and the tray.
  const viewInset = { top: 6, bottom: 6, left: edge.left + 8, right: edge.right + BUTTON + 8 };
  const inset = editing
    ? { top: 56, bottom: trayH + edge.bottom + 6, left: edge.left, right: edge.right }
    : viewInset;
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
          phase={phase}
          editing={editing}
          selectedId={selected?.id}
          onTile={onTile}
          onObject={mode.kind === 'edit' ? onObject : undefined}
          onMoveObject={mode.kind === 'edit' ? onMoveObject : undefined}
          selectedOverlay={selected && mode.kind === 'edit' ? (
            <RemoveBubble
              selected={selected}
              busy={busy}
              onRemove={async () => { if (await run(() => call<Island>(`/island/objects/${selected.id}`, { method: 'DELETE' }), selected.kind === 'landmark' ? `${selected.name} is back in your tray.` : undefined)) setSelected(null); }}
              onClose={() => setSelected(null)}
            />
          ) : null}
          actor={actor}
          inset={inset}
          fitInset={viewInset}
        />
      ) : (
        <View style={styles.loading}><PixelText style={{ color: colors.parchment }}>Rowing out to your island…</PixelText></View>
      )}

      {!editing ? (
        <>
          <View style={[styles.abs, { top: edge.top, left: edge.left }]}>
            <PortraitBadge
              portrait={(box) => <Creature look={creature} mood={mood} zoom={box / creatureBox(creature.stage)} />}
              code={creature.code}
              subtitle={`${STAGE_NAME[creature.stage]} · ${mood}`}
              progress={progress}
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
            <Reanimated.View style={bumpStyle} onLayout={(e) => setDecorateBox(e.nativeEvent.layout)}>
              <HudChip icon="build" text="Decorate" on label="Decorate the island" onPress={() => startDecorating()} />
            </Reanimated.View>
          </View>
        </>
      ) : (
        <>
          {hint ? <Toast text={hint} tone="hint" style={[styles.abs, styles.hint, { top: edge.top }]} /> : null}
          <View style={[styles.abs, styles.toolbar, { top: edge.top, right: edge.right }]}>
            <HudChip text="?" label="Where materials come from" onPress={() => { setSelected(null); setTip(true); }} />
            <HudChip icon="check" text="Done" on label="Done decorating" onPress={() => { setMode({ kind: 'view' }); setSelected(null); setMsg(null); }} />
          </View>
          {island ? (
            <View style={[styles.abs, { left: edge.left, right: edge.right, bottom: edge.bottom, height: trayH }]}>
              <DecorTray key={trayTab ?? 'all'} island={island} startTab={trayTab} placing={mode.kind === 'place' ? mode.ref : null} onPick={(ref, landmark) => { setSelected(null); setMode({ kind: 'place', ref, landmark }); }} />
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

      {newLandmark && !earned && !flying && !editing && !evolved ? <LandmarkPopup landmark={newLandmark} onPlace={() => seenLandmark(true)} onLater={() => seenLandmark(false)} /> : null}
      {earned && !flying && !editing && !evolved ? <EarnedPopup earned={earned} onCollect={collect} /> : null}
      {flying ? (
        <FlyingMaterials
          mats={flying}
          to={decorateBox
            ? { x: edge.left + decorateBox.x + decorateBox.width / 2, y: viewport.height - edge.bottom - TOOLBAR_H + decorateBox.y + decorateBox.height / 2 }
            : { x: edge.left + 150, y: viewport.height - edge.bottom - TOOLBAR_H / 2 }}
          onLand={() => bump.set(withSequence(withTiming(1.18, { duration: 90 }), withTiming(1, { duration: 160 })))}
          onDone={() => { setFlying(null); onEarnedSeen(); }}
        />
      ) : null}
      {tip && editing ? <MaterialsTip onClose={closeTip} /> : null}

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
            {s.avatarUrl ? <Art source={{ uri: s.avatarUrl }} style={styles.avatar} /> : null}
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
