import { clamp, createPixels, hasAlpha, type Kernel, type Pixels } from './pixels.ts';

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
