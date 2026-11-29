import pngjs from 'pngjs';
import { hasPart, patternTone, renderSprite, STAGES } from './sprite.js';

const { PNG } = pngjs;

describe('creature sprite renderer', () => {
  it.each(['hatchling', 'juvenile', 'adult'] as const)('draws a full idle row for each body at the %s stage', (stage) => {
    for (const body of ['upright', 'fourlegged'] as const) {
      const img = PNG.sync.read(renderSprite({ body, palette: 'peach', pattern: 'spots', eyes: 'sparkle', ears_horns: 'pointy', tail: 'fluffy' }, stage));
      const { cell, scale, frames } = STAGES[stage];
      expect([img.width, img.height]).toEqual([frames[body] * cell * scale, cell * scale]);
    }
  });

  it('has ears, horns, tails and eyes for every stage and body', () => {
    for (const stage of ['hatchling', 'juvenile', 'adult'] as const)
      for (const body of ['upright', 'fourlegged'] as const) {
        for (const e of ['round', 'nub', 'pointy', 'floppy', 'antennae', 'curl', 'fin', 'leaf', 'antlers']) expect(hasPart(stage, body, `ears_${e}`)).toBe(true);
        for (const t of ['puff', 'leaf', 'curly', 'fluffy', 'spade', 'flame']) expect(hasPart(stage, body, `tail_${t}`)).toBe(true);
        for (const e of ['sparkle', 'sleepy', 'button', 'almond', 'lashes', 'cat', 'heart', 'odd', 'happy', 'asleep']) expect(hasPart(stage, body, `eyes_${e}`)).toBe(true);
      }
  });

  it('changes pixels when the genes change, and is deterministic', () => {
    const g = { body: 'upright', palette: 'mint', pattern: 'none', eyes: 'round', ears_horns: 'none', tail: 'nub' };
    const plain = renderSprite(g, 'adult');
    expect(renderSprite(g, 'adult').equals(plain)).toBe(true);
    expect(renderSprite({ ...g, ears_horns: 'antlers' }, 'adult').equals(plain)).toBe(false);
    expect(renderSprite({ ...g, pattern: 'stripes' }, 'adult').equals(plain)).toBe(false);
    expect(renderSprite(g, 'adult', 'happy').equals(plain)).toBe(false);
  });

  it('patterns are stable functions of position', () => {
    const box = { x0: 10, y0: 10, x1: 40, y1: 50 };
    expect(patternTone('belly', 25, 40, box, 64)).toBe('light');
    expect(patternTone('none', 25, 40, box, 64)).toBeNull();
    expect(patternTone('spots', 20, 20, box, 64)).toBe(patternTone('spots', 20, 20, box, 64));
  });
});
