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
export const clamp = (value: number) => Math.round(Math.max(0, Math.min(255, value)));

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
