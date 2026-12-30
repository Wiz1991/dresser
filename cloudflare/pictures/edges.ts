import { type Colour, createPixels, crop, hasAlpha, type Pixels } from './pixels.ts';

export interface Edges {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type Filling = 'background' | 'copy' | 'mirror';

export function extend(from: Pixels, edges: Edges, filling: Filling, ground: Colour): Pixels {
  const width = from.width + edges.left + edges.right;
  const height = from.height + edges.top + edges.bottom;
  const to = createPixels(width, height, from.channels);
  const columns = Array.from({ length: width }, (_, x) => find(x - edges.left, from.width));
  const rows = Array.from({ length: height }, (_, y) => find(y - edges.top, from.height));

  function find(at: number, size: number) {
    if (at >= 0 && at < size) {
      return at;
    }
    if (filling === 'background') {
      return -1;
    }
    if (filling === 'copy') {
      return at < 0 ? 0 : size - 1;
    }

    const round = ((at % (2 * size)) + 2 * size) % (2 * size);
    return round < size ? round : 2 * size - 1 - round;
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * from.channels;
      const isOutside = rows[y] < 0 || columns[x] < 0;
      const source = (rows[y] * from.width + columns[x]) * from.channels;

      for (let channel = 0; channel < from.channels; channel++) {
        to.data[at + channel] = isOutside ? ground[channel] : from.data[source + channel];
      }
    }
  }

  return to;
}

export function trim(from: Pixels, ground: Colour | undefined, threshold: number): Pixels {
  const { data, width, height, channels } = from;
  const colours = channels < 3 ? 1 : 3;
  const alphaAt = hasAlpha(from) ? channels - 1 : -1;
  const wanted: number[] = ground ? [...ground] : [...data.subarray(0, channels)];

  if (ground && channels < 4) {
    wanted[alphaAt] = ground[3];
  }

  const groundAlpha = alphaAt < 0 ? 255 : wanted[alphaAt];
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * channels;
      const alpha = alphaAt < 0 ? 255 : data[at + alphaAt];
      let isDifferent = Math.abs(alpha - groundAlpha) > threshold;

      for (let channel = 0; channel < colours && !isDifferent; channel++) {
        const own = (data[at + channel] * alpha) / 255;
        isDifferent = Math.abs(own - (wanted[channel] * groundAlpha) / 255) > threshold;
      }

      if (isDifferent) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = y;
      }
    }
  }

  if (right < 0) {
    return from;
  }

  return crop(from, { left, top, width: right - left + 1, height: bottom - top + 1 });
}
