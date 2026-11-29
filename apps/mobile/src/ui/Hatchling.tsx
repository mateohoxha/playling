import { hatchlingSheets, HATCHLING_SCALE } from '../../assets/sprites/hatchling';
import type { Creature } from '../lib/api';
import { Sprite } from './Sprite';

// art/playling-sprites-v1.json, sheet "hatchling": 32 px cells, 16 x 3.
const CELL = 32 * HATCHLING_SCALE;
const SHEET_W = 512 * HATCHLING_SCALE;
const SHEET_H = 96 * HATCHLING_SCALE;
const IDLE = { upright: { row: 1, frames: 4 }, fourlegged: { row: 2, frames: 8 } } as const;

export function Hatchling({ creature }: { creature: Creature }) {
  const body = creature.genes.body.id === 'fourlegged' ? 'fourlegged' : 'upright';
  const source = hatchlingSheets[creature.genes.palette.id] ?? hatchlingSheets.mint;
  return <Sprite source={source} cell={CELL} sheetWidth={SHEET_W} sheetHeight={SHEET_H} {...IDLE[body]} fps={body === 'upright' ? 4 : 8} />;
}
