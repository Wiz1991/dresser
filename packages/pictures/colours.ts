import { type Colour, clamp, createPixels, hasAlpha, type Pixels } from './pixels.ts';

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
