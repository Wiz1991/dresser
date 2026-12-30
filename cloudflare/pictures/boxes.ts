import { createPixels, type Pixels } from './pixels.ts';

const getNumber = (tag: string, name: string, whole: number) => {
  const text = new RegExp(`\\s${name}="([^"]+)"`).exec(tag)?.[1] ?? '0';
  return text.endsWith('%') ? (parseFloat(text) / 100) * whole : parseFloat(text);
};

export function drawBoxes(svg: string, { width, height }: Pixels): Pixels {
  const drawn = createPixels(width, height, 4);

  for (const [tag] of svg.matchAll(/<rect [^>]*>/g)) {
    const left = getNumber(tag, 'x', width);
    const top = getNumber(tag, 'y', height);
    const right = left + getNumber(tag, 'width', width);
    const bottom = top + getNumber(tag, 'height', height);
    const radius = getNumber(tag, 'rx', width);
    const isWhite = /fill="(#fff(?:fff)?|white)"/.test(tag);

    for (let y = Math.max(0, Math.floor(top)); y < Math.min(height, bottom); y++) {
      for (let x = Math.max(0, Math.floor(left)); x < Math.min(width, right); x++) {
        const across = Math.max(left + radius - x - 0.5, x + 0.5 - right + radius, 0);
        const down = Math.max(top + radius - y - 0.5, y + 0.5 - bottom + radius, 0);
        const cover = radius
          ? Math.min(1, Math.max(0, radius - Math.hypot(across, down) + 0.5))
          : 1;
        const at = (y * width + x) * 4;
        drawn.data.fill(isWhite ? 255 : 0, at, at + 3);
        drawn.data[at + 3] = Math.max(drawn.data[at + 3], Math.round(cover * 255));
      }
    }
  }

  return drawn;
}
