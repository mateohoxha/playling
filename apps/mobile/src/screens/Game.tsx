// The home screen once a Playling has hatched: the island fills the landscape screen like a game world,
// the Playling stands on it, and everything else is one tap away in the HUD.
//
//   top left      portrait badge (mood, progress to the next stage) -> Playling panel
//   right edge    Playling, Items, Games, Friends, Stats -> side panels that slide in from the right
//   bottom left   settings, time of day and Decorate (build mode); pinch to zoom, drag to pan
//   build mode    hint on top, Done top right, decorations tray along the bottom (tip the first time)
//   after a sync  the materials each game earned, flying into the Decorate button
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View, useWindowDimensions, type LayoutRectangle } from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import type { Island, IslandObject, Me, SyncEarned } from '../lib/api';
import { getFlag, setFlag } from '../lib/flags';
import { setPref, usePrefs } from '../lib/prefs';
import { feel, useMusic } from '../lib/sound';
import { useSession } from '../lib/session';
import { GoldButton, Panel, PixelText, SectionTitle } from '../ui/components';
import { Creature, creatureBox, type CreatureAnim } from '../ui/Creature';
import { PHASES, PHASE_LABEL, usePhase, type Phase } from '../ui/fx';
import { GamesList } from '../ui/GamesList';
import { HudButton, HudChip, PortraitBadge, SidePanel, Toast, useHudEdges } from '../ui/hud';
import { ACTOR_SHADOW, actorShadowBox, freeSpot, IslandView, takenCells, type Actor } from '../ui/IslandView';
import { ISO_H, ISO_W } from '../ui/iso';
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

  async function run(fn: () => Promise<Island>, done?: string, sound?: 'place' | 'remove') {
    setBusy(true);
    setMsg(null);
    try {
      setIsland(await fn());
      if (done) setMsg(done);
      if (sound) feel(sound, sound === 'place' ? 'medium' : 'light');
      return true;
    } catch (e) {
      feel('nope', 'warning');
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
    stopWalk();
    setHappy(true);
    setTalking(true);
    if (growth.mood.id === 'sleepy' && !awake) feel('wake', 'medium');
    else feel('happy', 'light');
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

  // Music: the day loop, and the lullaby once the sun is down.
  useMusic(true, phase === 'dusk' || phase === 'night');

  // Wandering: the Playling strolls between free cells and rests in between; a sleepy one naps where
  // it is. The walk itself is a native animation from `pos` towards `walk.to`; pos jumps at the end.
  const home = island ? freeSpot(island.size, island.window, island.objects) : null;
  const taken = useMemo(() => (island ? takenCells(island.objects) : null), [island]);
  const [stood, setPos] = useState<{ x: number; y: number } | null>(null);
  // Where it last stopped, unless something now stands there (then home, the free spot nearest the middle).
  const pos = stood && taken && !taken.has(`${Math.round(stood.x)},${Math.round(stood.y)}`) ? stood : home;
  const [walk, setWalk] = useState<{ to: { x: number; y: number }; du: number; dv: number } | null>(null);
  const [stroll] = useState(() => new Animated.Value(0));
  const sleeping = mood === 'sleepy';
  const resting = editing || talking || happy || sleeping || !!panel || !island;
  const stopWalk = () => {
    if (!walk) return;
    stroll.stopAnimation((v) => {
      if (pos) setPos({ x: pos.x + walk.du * v, y: pos.y + walk.dv * v });
      setWalk(null);
      stroll.setValue(0);
    });
  };
  useEffect(() => {
    if (resting || walk || !pos || !island || !taken) return;
    const t = setTimeout(() => {
      const to = wanderTarget(pos, island.size, island.window, taken);
      if (!to) return;
      const du = to.x - pos.x, dv = to.y - pos.y, dist = Math.hypot(du, dv);
      setWalk({ to, du, dv });
      stroll.setValue(0);
      Animated.timing(stroll, { toValue: 1, duration: (dist / 1.1) * 1000, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }).start(({ finished }) => {
        if (!finished) return;
        setPos(to);
        setWalk(null);
        stroll.setValue(0);
      });
    }, 2500 + Math.random() * 4500);
    return () => clearTimeout(t);
    // Restart the rest timer only when where it stands changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resting, walk, pos?.x, pos?.y, island, taken, stroll]);
  useEffect(() => {
    if (resting && walk) stopWalk();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resting]);

  const anim: CreatureAnim | undefined = happy ? 'hop' : walk ? 'walk' : sleeping ? 'sleep' : undefined;
  // On screen a step of +u goes right and down, +v goes left and down: walking right on screen faces right.
  const flip = !!walk && walk.du - walk.dv > 0;
  const actor: Actor | null = pos && !editing ? {
    ...pos,
    size: (k, k1) => ({ width: actorPx(creature.stage, k, k1), height: actorPx(creature.stage, k, k1) }),
    render: (k, k1) => {
      const sx = walk ? ((walk.du - walk.dv) * ISO_W) / 2 * k : 0, sy = walk ? ((walk.du + walk.dv) * ISO_H) / 2 * k : 0;
      // Always pass the same transform shape: dropping a native-driven transform (style null when the
      // walk ends) makes Animated reset it to null on native, which crashes in _validateTransforms.
      const move = { transform: [{ translateX: Animated.multiply(stroll, sx) }, { translateY: Animated.multiply(stroll, sy) }] };
      const a = actorPx(creature.stage, k, k1);
      return (
        <Animated.View style={move}>
          <View pointerEvents="none" style={{ position: 'absolute', backgroundColor: ACTOR_SHADOW, ...actorShadowBox(a, a, k) }} />
          <Pressable onPress={pet} accessibilityRole="button" accessibilityLabel={mood === 'sleepy' ? 'Wake your Playling' : 'Pet your Playling'} hitSlop={12}>
            <Creature look={creature} mood={mood} happy={happy} anim={anim} flip={flip} zoom={actorPx(creature.stage, k, k1) / creatureBox(creature.stage)} />
          </Pressable>
        </Animated.View>
      );
    },
    overlay: talking ? <Speech text={line} /> : null,
    ownShadow: true,
  } : null;

  const onTile = async (x: number, y: number) => {
    if (mode.kind === 'place') {
      const body = { kind: mode.landmark ? 'landmark' : 'decoration', ref: mode.ref, x, y };
      if (await run(() => call<Island>('/island/objects', { method: 'POST', body }), mode.landmark ? `${island?.landmarkTray.find((l) => l.theme === mode.ref)?.name} is on your island!` : undefined, 'place')) setMode({ kind: 'edit' });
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
    return run(() => call<Island>(`/island/objects/${o.id}`, { method: 'PATCH', body: { x, y } }), undefined, 'place');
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
              onRemove={async () => { if (await run(() => call<Island>(`/island/objects/${selected.id}`, { method: 'DELETE' }), selected.kind === 'landmark' ? `${selected.name} is back in your tray.` : undefined, 'remove')) setSelected(null); }}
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

/**
 * Somewhere to stroll to: a random free cell 2 to 4 cells away along a clear straight line, or null.
 */
function wanderTarget(from: { x: number; y: number }, size: number, w: { x0: number; y0: number }, taken: Set<string>) {
  const fx = Math.round(from.x), fy = Math.round(from.y);
  const free = (x: number, y: number) => x >= w.x0 && y >= w.y0 && x < w.x0 + size && y < w.y0 + size && !taken.has(`${x},${y}`);
  for (let tries = 0; tries < 24; tries++) {
    const dx = Math.round((Math.random() * 2 - 1) * 4), dy = Math.round((Math.random() * 2 - 1) * 4);
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 2 || !free(fx + dx, fy + dy)) continue;
    let clear = true;
    for (let t = 0.1; t < 1 && clear; t += 0.1) clear = free(Math.round(from.x + (fx + dx - from.x) * t), Math.round(from.y + (fy + dy - from.y) * t));
    if (clear) return { x: fx + dx, y: fy + dy };
  }
  return null;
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
      <SoundSettings />
      <Panel>
        <SectionTitle>Account</SectionTitle>
        <PixelText style={styles.muted}>{me.user.email}</PixelText>
        <GoldButton kind="danger" label="Sign out" onPress={onSignOut} />
      </Panel>
    </>
  );
}

/** Music, sounds, vibration, and the cleaner font for people who find the pixel font hard to read. */
function SoundSettings() {
  const p = usePrefs();
  const row = (label: string, note: string, on: boolean, flip: () => void) => (
    <View style={styles.prefRow}>
      <View style={{ flex: 1 }}>
        <PixelText>{label}</PixelText>
        <PixelText style={styles.muted}>{note}</PixelText>
      </View>
      <HudChip text={on ? 'On' : 'Off'} on={on} label={`${label}: ${on ? 'on' : 'off'}`} onPress={flip} />
    </View>
  );
  return (
    <>
      <Panel>
        <SectionTitle>Sound</SectionTitle>
        {row('Music', 'Cozy island tunes, a lullaby at night', p.music, () => setPref('music', !p.music))}
        {row('Sound effects', 'Taps, pops and happy chirps', p.sounds, () => setPref('sounds', !p.sounds))}
        {row('Vibration', 'Light taps on your phone', p.haptics, () => setPref('haptics', !p.haptics))}
      </Panel>
      <Panel>
        <SectionTitle>Accessibility</SectionTitle>
        {row('Cleaner font', 'Every text in a rounded, easy-to-read font instead of the pixel font', p.cleanFont, () => setPref('cleanFont', !p.cleanFont))}
      </Panel>
    </>
  );
}

const styles = StyleSheet.create({
  prefRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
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
