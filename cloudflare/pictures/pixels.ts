export interface Pixels {
  data: Uint8Array;
  width: number;
  height: number;
  channels: number;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type Colour = [number, number, number, number];
export type Kernel = 'lanczos3' | 'cubic';

export const createPixels = (width: number, height: number, channels: number): Pixels => ({
  data: new Uint8Array(width * height * channels),
  width,
  height,
  channels,
});

export const hasAlpha = ({ channels }: Pixels) => channels === 4 || channels === 2;
const clamp = (value: number) => Math.round(Math.max(0, Math.min(255, value)));

export function ensureAlpha(from: Pixels): Pixels {
  if (hasAlpha(from)) {
    return from;
  }

  return convert(from, from.channels + 1, 255);
}

export const removeAlpha = (from: Pixels): Pixels =>
  hasAlpha(from) ? convert(from, from.channels - 1) : from;

function convert(from: Pixels, channels: number, fill = 255): Pixels {
  const to = createPixels(from.width, from.height, channels);

  for (let i = 0, a = 0, b = 0; i < from.width * from.height; i++) {
    for (let channel = 0; channel < channels; channel++) {
      to.data[b + channel] = channel < from.channels ? from.data[a + channel] : fill;
    }

    a += from.channels;
    b += channels;
  }

  return to;
}

export function toColour(from: Pixels): Pixels {
  if (from.channels > 2) {
    return from;
  }

  const to = createPixels(from.width, from.height, from.channels + 2);

  for (let i = 0; i < from.width * from.height; i++) {
    const grey = from.data[i * from.channels];
    to.data.fill(grey, i * to.channels, i * to.channels + 3);

    if (from.channels === 2) {
      to.data[i * 4 + 3] = from.data[i * 2 + 1];
    }
  }

  return to;
}

const LIGHT = Float32Array.from({ length: 256 }, (_, byte) => {
  const value = byte / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
});

const BYTE = Uint8Array.from({ length: 4097 }, (_, step) => {
  const light = step / 4096;
  return clamp(255 * (light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055));
});

export function toGrey(from: Pixels): Pixels {
  if (from.channels < 3) {
    return from;
  }

  const to = createPixels(from.width, from.height, from.channels - 2);

  for (let i = 0; i < from.width * from.height; i++) {
    const at = i * from.channels;

    const light =
      0.2126 * LIGHT[from.data[at]] +
      0.7152 * LIGHT[from.data[at + 1]] +
      0.0722 * LIGHT[from.data[at + 2]];

    to.data[i * to.channels] = BYTE[Math.round(light * 4096)];

    if (to.channels === 2) {
      to.data[i * 2 + 1] = from.data[at + 3];
    }
  }

  return to;
}

export function flatten(from: Pixels, [r, g, b]: Colour): Pixels {
  if (!hasAlpha(from)) {
    return from;
  }

  const to = createPixels(from.width, from.height, from.channels - 1);
  const ground = [r, g, b];

  for (let i = 0; i < from.width * from.height; i++) {
    const alpha = from.data[i * from.channels + to.channels] / 255;

    for (let channel = 0; channel < to.channels; channel++) {
      to.data[i * to.channels + channel] = clamp(
        from.data[i * from.channels + channel] * alpha + ground[channel] * (1 - alpha),
      );
    }
  }

  return to;
}

export function crop(from: Pixels, { left, top, width, height }: Box): Pixels {
  if (left < 0 || top < 0 || width < 1 || height < 1) {
    throw new Error('extract_area: bad extract area');
  }
  if (left + width > from.width || top + height > from.height) {
    throw new Error('extract_area: bad extract area');
  }

  const to = createPixels(width, height, from.channels);
  const line = width * from.channels;

  for (let y = 0; y < height; y++) {
    const start = ((top + y) * from.width + left) * from.channels;
    to.data.set(from.data.subarray(start, start + line), y * line);
  }

  return to;
}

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

const sinc = (x: number) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));

const KERNELS: Record<Kernel, { reach: number; weigh: (x: number) => number }> = {
  lanczos3: { reach: 3, weigh: x => (Math.abs(x) < 3 ? sinc(x) * sinc(x / 3) : 0) },
  cubic: {
    reach: 2,
    weigh: signed => {
      const x = Math.abs(signed);
      if (x < 1) {
        return 1.5 * x ** 3 - 2.5 * x ** 2 + 1;
      }

      return x < 2 ? -0.5 * x ** 3 + 2.5 * x ** 2 - 4 * x + 2 : 0;
    },
  },
};

interface Weights {
  starts: Int32Array;
  weights: Float32Array;
  most: number;
}

function planWeights(from: number, to: number, kernel: Kernel): Weights {
  const { reach, weigh } = KERNELS[kernel];
  const step = from / to;
  const spread = Math.max(1, step);
  const most = Math.ceil(reach * spread) * 2 + 1;
  const starts = new Int32Array(to);
  const weights = new Float32Array(to * most);

  for (let i = 0; i < to; i++) {
    const centre = (i + 0.5) * step - 0.5;
    const start = Math.ceil(centre - reach * spread);
    let sum = 0;
    starts[i] = start;

    for (let k = 0; k < most; k++) {
      const weight = weigh((start + k - centre) / spread);
      weights[i * most + k] = weight;
      sum += weight;
    }

    for (let k = 0; k < most; k++) {
      weights[i * most + k] /= sum;
    }
  }

  return { starts, weights, most };
}

export function shrink(from: Pixels, times: number): Pixels {
  const { data, channels } = from;
  const to = createPixels(Math.ceil(from.width / times), Math.ceil(from.height / times), channels);
  const line = to.width * channels;
  const sums = new Uint32Array(line);

  for (let y = 0; y < to.height; y++) {
    const end = Math.min(from.height, (y + 1) * times);
    const rows = end - y * times;
    sums.fill(0);

    for (let row = y * times; row < end; row++) {
      let at = row * from.width * channels;

      for (let x = 0; x < from.width; x++) {
        const target = Math.trunc(x / times) * channels;

        for (let channel = 0; channel < channels; channel++) {
          sums[target + channel] += data[at++];
        }
      }
    }

    for (let i = 0; i < line; i++) {
      const columns = Math.min(times, from.width - Math.trunc(i / channels) * times);
      to.data[y * line + i] = Math.round(sums[i] / (rows * columns));
    }
  }

  return to;
}

export function scale(whole: Pixels, width: number, height: number, kernel: Kernel): Pixels {
  if (width === whole.width && height === whole.height) {
    return whole;
  }

  const spare = Math.trunc(Math.min(whole.width / width, whole.height / height) / 2);
  const isShrunk = spare > 1 && !hasAlpha(whole);
  const times = isShrunk ? spare : 1;
  const from = isShrunk ? shrink(whole, times) : whole;
  const { channels } = from;
  const alphaAt = hasAlpha(from) ? channels - 1 : -1;
  const across = planWeights(whole.width / times, width, kernel);
  const down = planWeights(whole.height / times, height, kernel);
  const line = width * channels;
  const kept = new Map<number, Float32Array>();

  const getLine = (wanted: number) => {
    const y = Math.max(0, Math.min(from.height - 1, wanted));
    let row = kept.get(y);

    if (!row) {
      row = new Float32Array(line);
      scaleLine(from, y, row, across, alphaAt);
      kept.set(y, row);
    }

    return row;
  };

  const to = createPixels(width, height, channels);
  const sums = new Float32Array(line);

  for (let y = 0; y < height; y++) {
    sums.fill(0);
    const start = down.starts[y];

    for (let k = 0; k < down.most; k++) {
      const weight = down.weights[y * down.most + k];

      if (weight) {
        const row = getLine(start + k);

        for (let i = 0; i < line; i++) {
          sums[i] += row[i] * weight;
        }
      }
    }

    for (const old of kept.keys()) {
      if (old < start) {
        kept.delete(old);
      }
    }

    writeLine(to, y, sums, alphaAt);
  }

  return to;
}

function scaleLine(
  { data, width, channels }: Pixels,
  y: number,
  row: Float32Array,
  { starts, weights, most }: Weights,
  alphaAt: number,
) {
  const first = y * width * channels;

  if (channels === 3) {
    scaleOpaqueLine(data, first, width, row, { starts, weights, most });
    return;
  }

  for (let x = 0; x < starts.length; x++) {
    const at = x * channels;

    for (let k = 0; k < most; k++) {
      const weight = weights[x * most + k];
      if (!weight) {
        continue;
      }

      const column = Math.max(0, Math.min(width - 1, starts[x] + k));
      const source = first + column * channels;
      const share = alphaAt < 0 ? weight : (weight * data[source + alphaAt]) / 255;

      for (let channel = 0; channel < channels; channel++) {
        row[at + channel] += data[source + channel] * (channel === alphaAt ? weight : share);
      }
    }
  }
}

function scaleOpaqueLine(
  data: Uint8Array,
  first: number,
  width: number,
  row: Float32Array,
  { starts, weights, most }: Weights,
) {
  for (let x = 0; x < starts.length; x++) {
    let red = 0;
    let green = 0;
    let blue = 0;

    for (let k = 0; k < most; k++) {
      const weight = weights[x * most + k];
      const column = Math.max(0, Math.min(width - 1, starts[x] + k));
      const source = first + column * 3;
      red += data[source] * weight;
      green += data[source + 1] * weight;
      blue += data[source + 2] * weight;
    }

    row[x * 3] = red;
    row[x * 3 + 1] = green;
    row[x * 3 + 2] = blue;
  }
}

function writeLine(
  { data, width, channels }: Pixels,
  y: number,
  sums: Float32Array,
  alphaAt: number,
) {
  const first = y * width * channels;

  if (alphaAt < 0) {
    for (let i = 0; i < width * channels; i++) {
      data[first + i] = clamp(sums[i]);
    }

    return;
  }

  for (let x = 0; x < width; x++) {
    const at = x * channels;
    const alpha = alphaAt < 0 ? 255 : clamp(sums[at + alphaAt]);

    for (let channel = 0; channel < channels; channel++) {
      const value = sums[at + channel];

      if (channel === alphaAt) {
        data[first + at + channel] = alpha;
      } else {
        data[first + at + channel] = alpha ? clamp((value * 255) / alpha) : 0;
      }
    }
  }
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

export function normalise(from: Pixels): Pixels {
  const colours = from.channels < 3 ? 1 : 3;
  const counts = new Uint32Array(256);
  const total = from.width * from.height;

  for (let i = 0; i < total; i++) {
    let sum = 0;

    for (let channel = 0; channel < colours; channel++) {
      sum += from.data[i * from.channels + channel];
    }

    counts[Math.round(sum / colours)]++;
  }

  const find = (share: number) => {
    let seen = 0;

    for (let value = 0; value < 256; value++) {
      seen += counts[value];

      if (seen > total * share) {
        return value;
      }
    }

    return 255;
  };

  const low = find(0.01);
  const high = find(0.99);
  if (high - low < 3) {
    return from;
  }

  const to = createPixels(from.width, from.height, from.channels);

  for (let at = 0; at < from.data.length; at++) {
    const isColour = at % from.channels < colours;
    to.data[at] = isColour ? clamp(((from.data[at] - low) * 255) / (high - low)) : from.data[at];
  }

  return to;
}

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
