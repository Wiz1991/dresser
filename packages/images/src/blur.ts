import { clamp, createPixels, hasAlpha, type Pixels } from './pixels.ts';

export function blur(from: Pixels, sigma: number): Pixels {
  const reach = Math.max(1, Math.ceil(sigma * Math.sqrt(-2 * Math.log(0.1))));
  const weights = Array.from({ length: reach * 2 + 1 }, (_, i) =>
    Math.exp(-((i - reach) ** 2) / (2 * sigma ** 2)),
  );
  const sum = weights.reduce((total, weight) => total + weight, 0);
  const { width, height, channels } = from;
  const between = new Float32Array(from.data.length);
  const to = createPixels(width, height, channels);

  const pass = (
    source: ArrayLike<number>,
    size: number,
    step: number,
    first: number,
    write: (at: number, value: number) => void,
  ) => {
    for (let i = 0; i < size; i++) {
      let value = 0;

      for (let k = -reach; k <= reach; k++) {
        const near = Math.max(0, Math.min(size - 1, i + k));
        value += source[first + near * step] * weights[k + reach];
      }

      write(first + i * step, value / sum);
    }
  };

  for (let y = 0; y < height; y++) {
    for (let channel = 0; channel < channels; channel++) {
      pass(from.data, width, channels, y * width * channels + channel, (at, value) => {
        between[at] = value;
      });
    }
  }

  for (let column = 0; column < width * channels; column++) {
    pass(between, height, width * channels, column, (at, value) => {
      to.data[at] = clamp(value);
    });
  }

  return to;
}

const FLAT = 1;
const JAGGED = 2;
const FLAT_UNTIL = 2;
const MOST_LIGHTER = 10;
const MOST_DARKER = 20;

export function sharpen(from: Pixels, sigma: number): Pixels {
  const soft = blur(from, sigma);
  const to = createPixels(from.width, from.height, from.channels);
  const alphaAt = hasAlpha(from) ? from.channels - 1 : -1;
  const perByte = 100 / 255;

  for (let at = 0; at < from.data.length; at++) {
    const difference = (from.data[at] - soft.data[at]) * perByte;
    const size = Math.abs(difference);
    const more = size < FLAT_UNTIL ? size * FLAT : FLAT_UNTIL + (size - FLAT_UNTIL) * JAGGED;
    const change = difference > 0 ? Math.min(more, MOST_LIGHTER) : -Math.min(more, MOST_DARKER);
    const isAlpha = at % from.channels === alphaAt;
    to.data[at] = isAlpha ? from.data[at] : clamp(from.data[at] + change / perByte);
  }

  return to;
}
