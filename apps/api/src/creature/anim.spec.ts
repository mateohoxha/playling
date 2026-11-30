import pngjs from 'pngjs';
import { animCell, ANIM_FRAMES, ANIMS, animFrames, findLegs, renderAnim } from './anim.js';
import { animLayers, STAGES } from './sprite.js';

const { PNG } = pngjs;
const genes = { body: 'upright', palette: 'peach', pattern: 'spots', eyes: 'sparkle', ears_horns: 'pointy', tail: 'fluffy' };

describe('creature animations', () => {
  it.each(['hatchling', 'juvenile', 'adult'] as const)('draws walk, hop and sleep rows for both bodies at the %s stage', (stage) => {
    for (const body of ['upright', 'fourlegged'])
      for (const anim of ANIMS) {
        const img = PNG.sync.read(renderAnim({ ...genes, body }, stage, anim));
        const c = animCell(stage) * STAGES[stage].scale;
        expect([img.width, img.height]).toEqual([ANIM_FRAMES * c, c]);
      }
  });

  it.each(['hatchling', 'juvenile', 'adult'] as const)('finds at least two legs on every %s body', (stage) => {
    for (const body of ['upright', 'fourlegged'] as const) {
      const { label } = findLegs(animLayers({ ...genes, body }, stage, 'normal').body);
      expect(new Set([...label].filter((l) => l >= 0)).size).toBe(2);
    }
  });

  it('moves: frames differ, and the hop leaves the ground', () => {
    const walk = animFrames(genes, 'adult', 'walk');
    expect(walk[0].data.equals(walk[2].data)).toBe(false);
    const bottom = (img: InstanceType<typeof PNG>) => {
      for (let y = img.height - 1; y >= 0; y--) for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3]) return y;
      return -1;
    };
    const hop = animFrames(genes, 'hatchling', 'hop');
    expect(bottom(hop[3])).toBeLessThan(bottom(hop[0]) - 4);
  });
});
