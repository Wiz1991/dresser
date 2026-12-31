import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { House, type LucideIcon, Plus, Sofa } from 'lucide-react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';

const web = join(import.meta.dirname, '../apps/web');
const out = join(web, 'public');

const logo = readFileSync(join(web, 'src/components/logo.svg'), 'utf8')
  .trim()
  .replace(/<\?xml.*?\?>|<!--.*?-->/gs, '')
  .trim();

const TILE = '#fff';
const INK = '#111';
const LIGHT = '#fafafa';
const FILL = 0.8;
const SAFE = 0.6;

if (!/viewBox="\S+ \S+ (\S+) \1"/.test(logo)) {
  throw new Error('logo.svg needs a square viewBox');
}

const mark = (k: number, ink = INK) => {
  const s = 512 * k;
  const at = (512 - s) / 2;

  return logo
    .replace('<svg', `<svg x="${at}" y="${at}" width="${s}" height="${s}"`)
    .replaceAll('currentColor', ink);
};

const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${body}</svg>`;

const tile = (k: number, r = 0) =>
  svg(`<rect width="512" height="512" rx="${r}" fill="${TILE}"/>${mark(k)}`);

const png = (s: string, size: number, name: string, flat = false) => {
  const p = sharp(Buffer.from(s), { density: 300 }).resize(size, size);

  return (flat ? p.flatten({ background: TILE }) : p)
    .png({ compressionLevel: 9 })
    .toFile(join(out, name));
};

const glyph = (I: LucideIcon) =>
  svg(
    `<circle cx="256" cy="256" r="256" fill="${TILE}"/><g transform="translate(136 136)">${renderToStaticMarkup(createElement(I, { size: 240, color: INK, strokeWidth: 1.75 }))}</g>`,
  );

writeFileSync(join(out, 'icon.svg'), tile(FILL, 96) + '\n');

writeFileSync(
  join(out, 'icon-tab.svg'),
  svg(
    `<style>g{color:${INK}}@media(prefers-color-scheme:dark){g{color:${LIGHT}}}</style><g>${mark(0.94, 'currentColor')}</g>`,
  ) + '\n',
);

await Promise.all([
  png(tile(FILL, 96), 32, 'icon-32.png'),
  png(tile(FILL * 0.93), 180, 'icon-180.png', true),
  png(tile(FILL, 96), 192, 'icon-192.png'),
  png(tile(FILL, 96), 512, 'icon-512.png'),
  png(tile(SAFE), 512, 'maskable-512.png', true),
  png(tile(SAFE), 192, 'maskable-192.png', true),
  png(svg(mark(0.94, '#fff')), 96, 'badge-96.png'),
  png(glyph(House), 96, 'go-today.png'),
  png(glyph(Plus), 96, 'go-add.png'),
  png(glyph(Sofa), 96, 'go-home.png'),
]);
