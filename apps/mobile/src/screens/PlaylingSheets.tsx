// The Playling's panels: mood, growth, traits, its card, the wardrobe, and the evolution celebration.
import { feel } from '../lib/sound';
import { GildedGlow } from '../ui/fx';
import { NineSlice } from '../ui/NineSlice';
import { useEffect, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, View, type ModalProps } from 'react-native';
import * as ItemArt from '../../assets/sprites/items';
import type { Growth, Item, Me, Slot } from '../lib/api';
import { useSession } from '../lib/session';
import { Bar, GoldButton, Panel, PixelText, SectionTitle } from '../ui/components';
import { Creature, creatureBox, useHop } from '../ui/Creature';
import { CreatureCard } from '../ui/CreatureCard';
import { ShareCard, useShareCard } from '../ui/ShareCard';
import { colors } from '../ui/theme';
import { Art } from '../ui/Art';

const STAGE_NAME: Record<string, string> = { hatchling: 'Hatchling', juvenile: 'Juvenile', adult: 'Adult' };
const SLOT_NAME: Record<Slot, string> = { hat: 'Hat', held: 'Held', back: 'Back' };
const TOTAL_ITEMS = 40;
/** iOS modals default to portrait; the app is landscape only. */
const LANDSCAPE: ModalProps['supportedOrientations'] = ['landscape', 'landscape-left', 'landscape-right'];

/** The Playling panel: how it feels, what it needs to grow, its traits, its card and what happened lately. */
export function PlaylingSheet({ me, happy, onPet }: { me: Me; happy: boolean; onPet(): void }) {
  const creature = me.creature!;
  const growth = me.growth!;
  const { style: hopStyle, hop } = useHop();
  return (
    <>
      <View style={styles.hero}>
        <Animated.View style={hopStyle}>
          <Creature look={creature} mood={growth.mood.id} happy={happy} zoom={150 / creatureBox(creature.stage)} onPress={() => { hop(); onPet(); }} />
        </Animated.View>
        <View style={{ flex: 1, gap: 6 }}>
          <NineSlice name="panel_parchment">
            <PixelText style={styles.speechText}>{growth.mood.line}</PixelText>
          </NineSlice>
          <PixelText style={styles.stageLabel}>{STAGE_NAME[creature.stage]} · feeling {growth.mood.id}</PixelText>
        </View>
      </View>

      {growth.pending.length ? (
        <View style={styles.pending}>
          {growth.pending.map((p) => (
            <PixelText key={p.appid} style={{ color: colors.goldLight, fontSize: 14 }}>
              {p.reason === 'playtime'
                ? `I'll celebrate ${p.name} when your playtime catches up (${Math.ceil((p.minutesNeeded ?? 0) / 60)} h to go).`
                : `${p.name} will count soon (3 hand-added finishes a week).`}
            </PixelText>
          ))}
        </View>
      ) : null}

      <EvolutionPanel growth={growth} />
      <TraitsPanel growth={growth} />
      <CreatureCard creature={creature} />
      {growth.recent.length ? <Recent growth={growth} /> : null}
    </>
  );
}

/** The wardrobe: a preview of the Playling wearing its items, and every item earned. */
export function ItemsSheet({ me, onChanged }: { me: Me; onChanged(): void }) {
  const { call } = useSession();
  const creature = me.creature!;
  return (
    <>
      <View style={styles.preview}>
        <Creature look={creature} mood={me.growth!.mood.id} zoom={130 / creatureBox(creature.stage)} />
      </View>
      <ItemsPanel growth={me.growth!} onChanged={onChanged} call={call} />
    </>
  );
}

function EvolutionPanel({ growth }: { growth: Growth }) {
  const e = growth.evolution;
  if (!e.next) {
    return (
      <Panel>
        <SectionTitle>Fully grown</SectionTitle>
        <PixelText style={styles.body}>Your Playling is an Adult. Its traits keep growing with every game.</PixelText>
      </Panel>
    );
  }
  const n = e.next;
  return (
    <Panel>
      <SectionTitle>{`Next: ${STAGE_NAME[n.stage]}`}</SectionTitle>
      <Req label="Games finished" have={e.finishes} need={n.finishes} />
      <Req label="Genres played" have={e.genresPlayed} need={n.genresPlayed} />
      {n.finishesAfterHatch ? <Req label="Finished since hatching" have={e.finishesAfterHatch} need={n.finishesAfterHatch} /> : null}
      <PixelText style={styles.small}>Trying new kinds of games and finishing them is what grows a Playling. Long sessions help a little.</PixelText>
    </Panel>
  );
}

function Req({ label, have, need }: { label: string; have: number; need: number }) {
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <PixelText style={styles.small}>{label}</PixelText>
        <PixelText style={[styles.small, have >= need && { color: colors.mint }]}>{Math.min(have, need)} / {need}</PixelText>
      </View>
      <Bar value={have} max={need} color={have >= need ? colors.mint : colors.gold} />
    </View>
  );
}

function TraitsPanel({ growth }: { growth: Growth }) {
  const [all, setAll] = useState(false);
  const shown = growth.traits.filter((t) => all || t.points > 0).slice(0, all ? 10 : 5);
  return (
    <Panel>
      <SectionTitle>Traits</SectionTitle>
      {shown.length ? (
        shown.map((t) => (
          <View key={t.trait} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <PixelText style={styles.small}>{t.name}</PixelText>
              <PixelText style={styles.small}>Tier {t.tier} · {t.points}{t.nextTierAt ? ` / ${t.nextTierAt}` : ''}</PixelText>
            </View>
            <Bar value={t.points} max={t.nextTierAt ?? t.points} />
          </View>
        ))
      ) : (
        <PixelText style={styles.small}>Play a game to start growing traits.</PixelText>
      )}
      <Pressable onPress={() => setAll((a) => !a)}>
        <PixelText style={styles.link}>{all ? 'Show fewer' : 'Show all 10'}</PixelText>
      </Pressable>
    </Panel>
  );
}

function ItemsPanel({ growth, onChanged, call }: { growth: Growth; onChanged(): void; call: ReturnType<typeof useSession>['call'] }) {
  const [picked, setPicked] = useState<Item | null>(null);
  const [error, setError] = useState<string | null>(null);
  const worn = Object.values(growth.equipped).filter(Boolean).length;
  async function toggle(item: Item) {
    setError(null);
    const wearing = growth.equipped[item.slot]?.replace(/_gilded$/, '') === item.id;
    try {
      await call('/creature/equip', { method: 'POST', body: { slot: item.slot, itemId: wearing ? null : item.id } });
      if (!wearing) feel('equip', 'light');
      onChanged();
      setPicked(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Panel>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <SectionTitle>Items</SectionTitle>
        <PixelText style={styles.small}>{growth.items.length} of {TOTAL_ITEMS} · wearing {worn}/{growth.slots}</PixelText>
      </View>
      {growth.items.length ? (
        <View style={styles.itemGrid}>
          {growth.items.map((i) => {
            const wearing = growth.equipped[i.slot]?.replace(/_gilded$/, '') === i.id;
            const art = ItemArt.art[i.gilded ? `${i.id}_gilded` : i.id] ?? ItemArt.art[i.id];
            return (
              <Pressable key={i.id} onPress={() => setPicked(i)} accessibilityLabel={i.gilded ? `Gilded ${i.name}` : i.name}>
                <NineSlice name={wearing ? 'slot_selected' : i.gilded ? 'slot_gilded' : 'slot'} contentStyle={styles.itemCell}>
                  {art ? (i.gilded ? <GildedGlow size={44}><Art source={art.src} style={{ width: 44, height: 44 }} /></GildedGlow> : <Art source={art.src} style={{ width: 44, height: 44 }} />) : null}
                </NineSlice>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <PixelText style={styles.small}>Finish a game to earn your first item. Each genre has 3, and each theme has a signature item.</PixelText>
      )}
      {picked ? (
        <View style={styles.itemInfo}>
          <PixelText bold style={{ color: picked.gilded ? colors.goldLight : colors.parchment }}>{picked.gilded ? 'Gilded ' : ''}{picked.name} <PixelText style={styles.small}>({SLOT_NAME[picked.slot]})</PixelText></PixelText>
          {picked.earnedByName ? <PixelText style={styles.small}>Earned by finishing {picked.earnedByName}</PixelText> : null}
          {picked.gilded ? <PixelText style={styles.small}>Gilded by a rare verified finish: fewer than 1 in 10 Steam players reach that ending.</PixelText> : null}
          <GoldButton kind="plain" label={growth.equipped[picked.slot]?.replace(/_gilded$/, '') === picked.id ? 'Take off' : 'Wear'} onPress={() => toggle(picked)} />
        </View>
      ) : null}
      {error ? <PixelText style={{ color: colors.goldLight }}>{error}</PixelText> : null}
    </Panel>
  );
}

function Recent({ growth }: { growth: Growth }) {
  const line = (r: Growth['recent'][number]) =>
    r.kind === 'finish' ? `Finished ${r.game}`
    : r.kind === 'milestone' ? `${r.game}: reached ${{ m1: '5', m2: '10', m3: '30', m4: '100' }[r.milestone ?? 'm1']} hours`
    : r.kind === 'new_genre' ? `First ${r.genre} game`
    : `Started ${r.game}`;
  return (
    <Panel>
      <SectionTitle>Lately</SectionTitle>
      {growth.recent.map((r, i) => (
        <PixelText key={i} style={styles.small}>· {line(r)}</PixelText>
      ))}
    </Panel>
  );
}

export function EvolutionModal({ me, onClose }: { me: Me; onClose(): Promise<void> }) {
  const { ref, share } = useShareCard();
  const [busy, setBusy] = useState(false);
  useEffect(() => feel('evolve', 'success'), []);
  return (
    <Modal transparent animationType="fade" supportedOrientations={LANDSCAPE}>
      <View style={styles.modalBg}>
        <View style={{ flexDirection: 'row', gap: 28, alignItems: 'center', padding: 20 }}>
          <View style={{ width: 360 }}>
            <ShareCard ref={ref} creature={me.creature!} growth={me.growth!} headline={`Now a ${STAGE_NAME[me.creature!.stage]}`} />
          </View>
          <View style={{ gap: 16, width: 220 }}>
            <PixelText bold style={styles.evolvedTitle}>Your Playling evolved!</PixelText>
            <GoldButton label="Share" onPress={() => share(me.creature!.code)} />
            <GoldButton kind="plain" label="Yay!" busy={busy} onPress={async () => { setBusy(true); await onClose(); setBusy(false); }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  preview: { alignItems: 'center' },
  speechText: { color: colors.woodDark, fontSize: 16 },
  stageLabel: { color: colors.muted, fontSize: 13 },
  pending: { borderWidth: 2, borderColor: colors.goldDark, padding: 10, gap: 4 },
  body: { fontSize: 16, color: colors.cream, lineHeight: 22 },
  small: { fontSize: 14, color: colors.parchment },
  link: { color: colors.goldLight, fontSize: 14 },
  itemGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  itemCell: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  itemWorn: { borderColor: colors.gold },
  itemGilded: { backgroundColor: colors.goldDark },
  itemInfo: { backgroundColor: colors.woodDark, padding: 10, gap: 6 },
  modalBg: { flex: 1, backgroundColor: 'rgba(31,23,36,0.92)', alignItems: 'center', justifyContent: 'center' },
  evolvedTitle: { fontSize: 26, color: colors.gold, textAlign: 'center' },
});
