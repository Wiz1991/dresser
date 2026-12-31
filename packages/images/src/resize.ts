import { extend } from './edges.ts';
import { crop, ensureAlpha, type Pixels } from './pixels.ts';
import { type Size, toColourValue } from './plan.ts';
import { scale } from './scale.ts';

interface Shape {
  width: number;
  height: number;
}

export function fitInside(from: Shape, size: Size): Shape {
  const across = size.width ? size.width / from.width : Number.POSITIVE_INFINITY;
  const down = size.height ? size.height / from.height : Number.POSITIVE_INFINITY;
  let ratio = Math.min(across, down);

  if (size.withoutEnlargement) {
    ratio = Math.min(1, ratio);
  }

  return multiply(from, ratio);
}

const multiply = ({ width, height }: Shape, ratio: number) => ({
  width: Math.max(1, Math.round(width * ratio)),
  height: Math.max(1, Math.round(height * ratio)),
});

export function planSize(from: Shape, size: Size): Shape {
  if (!size.width || !size.height || size.fit === 'inside' || size.fit === 'contain') {
    return fitInside(from, size);
  }
  if (size.fit === 'fill') {
    return { width: size.width, height: size.height };
  }

  return multiply(from, Math.max(size.width / from.width, size.height / from.height));
}

export function resize(picture: Pixels, size: Size): Pixels {
  const box = planSize(picture, size);
  const isLarger = box.width > picture.width || box.height > picture.height;
  const isKept = size.withoutEnlargement && isLarger;
  const { width, height } = isKept ? picture : box;
  const made = scale(picture, width, height, size.kernel ?? 'lanczos3');
  const isWhole = !size.width || !size.height;
  if (isWhole || size.fit === 'inside' || size.fit === 'fill' || size.fit === 'outside') {
    return made;
  }

  const acrossRoom = size.width! - width;
  const downRoom = size.height! - height;

  if (size.fit === 'contain') {
    const colour = toColourValue(size.background);
    const left = Math.floor(acrossRoom / 2);
    const top = Math.floor(downRoom / 2);
    const edges = { left, top, right: acrossRoom - left, bottom: downRoom - top };
    return extend(colour[3] < 255 ? ensureAlpha(made) : made, edges, 'background', colour);
  }

  return crop(made, {
    left: Math.max(0, Math.floor((1 - acrossRoom) / 2)),
    top: Math.max(0, Math.floor((1 - downRoom) / 2)),
    width: Math.min(width, size.width!),
    height: Math.min(height, size.height!),
  });
}
