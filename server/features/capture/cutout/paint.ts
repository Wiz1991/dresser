import { boxBlur } from './shapes.ts';

const OPAQUE = 0.985;

interface ClothAround {
  amount: Float32Array;
  colours: Float32Array[];
}

export function paintCutout(
  rgb: Uint8Array,
  alpha: Float32Array,
  width: number,
  height: number,
  perMaskPixel: number,
  gains: Uint8Array[],
): Buffer {
  const reach = Math.max(2, Math.round(perMaskPixel * 1.5));
  const cloth = keepCloth(rgb, alpha);
  const near = blurCloth(cloth, width, height, reach);
  const wide = blurCloth(cloth, width, height, reach * 3);
  const out = Buffer.alloc(alpha.length * 4);

  for (let i = 0; i < alpha.length; i++) {
    const cover = alpha[i];
    if (cover <= 0) {
      continue;
    }

    for (let channel = 0; channel < 3; channel++) {
      let value = rgb[i * 3 + channel];

      if (cover < OPAQUE) {
        const inside = getClothColour(near, wide, i, channel, value);
        value = value * cover * cover * 0.6 + inside * (1 - cover * cover * 0.6);
      }

      out[i * 4 + channel] = gains[channel][toByte(value)];
    }

    out[i * 4 + 3] = (cover * 255 + 0.5) | 0;
  }

  return out;
}

function toByte(value: number) {
  if (value < 0) {
    return 0;
  }

  return value > 255 ? 255 : (value + 0.5) | 0;
}

function getClothColour(
  near: ClothAround,
  wide: ClothAround,
  pixel: number,
  channel: number,
  own: number,
) {
  if (near.amount[pixel] > 0.02) {
    return near.colours[channel][pixel] / near.amount[pixel];
  }
  if (wide.amount[pixel] > 0.004) {
    return wide.colours[channel][pixel] / wide.amount[pixel];
  }

  return own;
}

function keepCloth(rgb: Uint8Array, alpha: Float32Array): ClothAround {
  const amount = new Float32Array(alpha.length);
  const colours = [0, 1, 2].map(() => new Float32Array(alpha.length));

  for (let i = 0; i < alpha.length; i++) {
    if (alpha[i] > OPAQUE) {
      amount[i] = 1;

      for (let channel = 0; channel < 3; channel++) {
        colours[channel][i] = rgb[i * 3 + channel];
      }
    }
  }

  return { amount, colours };
}

const blurCloth = (
  { amount, colours }: ClothAround,
  width: number,
  height: number,
  radius: number,
): ClothAround => ({
  amount: boxBlur(amount, width, height, radius),
  colours: colours.map(colour => boxBlur(colour, width, height, radius)),
});
