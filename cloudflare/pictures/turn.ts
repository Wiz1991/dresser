import { type Colour, clamp, createPixels, hasAlpha, type Pixels } from './pixels.ts';

export function turnUpright(from: Pixels, orientation: number): Pixels {
  if (orientation < 2 || orientation > 8) {
    return from;
  }

  const isSideways = orientation > 4;
  const width = isSideways ? from.height : from.width;
  const height = isSideways ? from.width : from.height;
  const to = createPixels(width, height, from.channels);
  const right = from.width - 1;
  const bottom = from.height - 1;

  const find: Record<number, (x: number, y: number) => [number, number]> = {
    2: (x, y) => [right - x, y],
    3: (x, y) => [right - x, bottom - y],
    4: (x, y) => [x, bottom - y],
    5: (x, y) => [y, x],
    6: (x, y) => [y, bottom - x],
    7: (x, y) => [right - y, bottom - x],
    8: (x, y) => [right - y, x],
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [fromX, fromY] = find[orientation](x, y);
      const source = (fromY * from.width + fromX) * from.channels;
      const at = (y * width + x) * from.channels;

      for (let channel = 0; channel < from.channels; channel++) {
        to.data[at + channel] = from.data[source + channel];
      }
    }
  }

  return to;
}

export function turn(from: Pixels, degrees: number, ground: Colour): Pixels {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const width = Math.round(Math.abs(from.width * cos) + Math.abs(from.height * sin));
  const height = Math.round(Math.abs(from.width * sin) + Math.abs(from.height * cos));
  const to = createPixels(width, height, from.channels);
  const { channels } = from;
  const alphaAt = hasAlpha(from) ? channels - 1 : -1;
  const groundAlpha = alphaAt < 0 ? 255 : ground[3];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x + 0.5 - width / 2;
      const dy = y + 0.5 - height / 2;
      const fromX = dx * cos + dy * sin + from.width / 2 - 0.5;
      const fromY = -dx * sin + dy * cos + from.height / 2 - 0.5;
      const left = Math.floor(fromX);
      const top = Math.floor(fromY);
      const sums = [0, 0, 0, 0];
      let alpha = 0;

      for (let k = 0; k < 4; k++) {
        const column = left + (k & 1);
        const row = top + (k >> 1);
        const isInside = column >= 0 && row >= 0 && column < from.width && row < from.height;
        const weight =
          (k & 1 ? fromX - left : 1 - fromX + left) * (k >> 1 ? fromY - top : 1 - fromY + top);
        const source = (row * from.width + column) * channels;
        const own = isInside && alphaAt >= 0 ? from.data[source + alphaAt] : 255;
        const share = (weight * (isInside ? own : groundAlpha)) / 255;
        alpha += share;

        for (let channel = 0; channel < channels; channel++) {
          sums[channel] += share * (isInside ? from.data[source + channel] : ground[channel]);
        }
      }

      const at = (y * width + x) * channels;

      for (let channel = 0; channel < channels; channel++) {
        if (channel === alphaAt) {
          to.data[at + channel] = clamp(alpha * 255);
        } else {
          to.data[at + channel] = alpha ? clamp(sums[channel] / alpha) : 0;
        }
      }
    }
  }

  return to;
}
