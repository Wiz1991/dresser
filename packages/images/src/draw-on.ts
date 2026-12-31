import { toColour } from './colours.ts';
import { clamp, ensureAlpha, type Pixels } from './pixels.ts';

export type Blend = 'over' | 'dest-in';

export function drawOn(ground: Pixels, layer: Pixels, left: number, top: number, blend: Blend) {
  const to = ensureAlpha(toColour(ground));
  const from = ensureAlpha(toColour(layer));
  const data = to === ground ? new Uint8Array(to.data) : to.data;

  for (let y = 0; y < to.height; y++) {
    for (let x = 0; x < to.width; x++) {
      const at = (y * to.width + x) * 4;
      const isInside = x >= left && y >= top && x < left + from.width && y < top + from.height;
      const source = ((y - top) * from.width + x - left) * 4;
      const alpha = isInside ? from.data[source + 3] / 255 : 0;

      if (blend === 'dest-in') {
        data[at + 3] = clamp(data[at + 3] * alpha);
        continue;
      }

      if (!alpha) {
        continue;
      }

      const under = (data[at + 3] / 255) * (1 - alpha);
      const both = alpha + under;

      for (let channel = 0; channel < 3; channel++) {
        data[at + channel] = clamp(
          (from.data[source + channel] * alpha + data[at + channel] * under) / both,
        );
      }

      data[at + 3] = clamp(both * 255);
    }
  }

  return { ...to, data };
}
