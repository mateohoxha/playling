// Scale2x (EPX): doubles pixel art without adding colours, rounding diagonal steps instead of
// making blocky 2x2 squares. Used as the base for the HD (2x) creature art, so every position
// (eyes, anchors, part layers) maps exactly to 2x.
import pngjs from 'pngjs';
const { PNG } = pngjs;

export function scale2x(src) {
  const W = src.width, H = src.height, out = new PNG({ width: W * 2, height: H * 2 });
  const key = (x, y) => {
    x = Math.min(W - 1, Math.max(0, x)); y = Math.min(H - 1, Math.max(0, y));
    const i = (y * W + x) * 4;
    return src.data[i + 3] ? src.data.readUInt32BE(i) : 0;
  };
  const put = (x, y, v) => out.data.writeUInt32BE(v >>> 0, (y * W * 2 + x) * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const P = key(x, y), A = key(x, y - 1), B = key(x + 1, y), C = key(x - 1, y), D = key(x, y + 1);
    let e0 = P, e1 = P, e2 = P, e3 = P;
    if (C === A && C !== D && A !== B) e0 = A;
    if (A === B && A !== C && B !== D) e1 = B;
    if (D === C && D !== B && C !== A) e2 = C;
    if (B === D && B !== A && D !== C) e3 = D;
    put(2 * x, 2 * y, e0); put(2 * x + 1, 2 * y, e1); put(2 * x, 2 * y + 1, e2); put(2 * x + 1, 2 * y + 1, e3);
  }
  return out;
}
