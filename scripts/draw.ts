import { join } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { DRAWING_HEIGHT, DRAWING_WIDTH, drawAll } from './drawings/index.ts';

const out = join(import.meta.dirname, '..', 'apps/web/src/components/drawings');
const browser = await chromium.launch();

const page = await browser.newPage({
  viewport: { width: DRAWING_WIDTH, height: DRAWING_HEIGHT },
  deviceScaleFactor: 2.5,
});

for (const { name, svg } of drawAll()) {
  await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg}`);
  const png = await page.screenshot({ omitBackground: true });

  await sharp(png)
    .webp({ quality: 93, alphaQuality: 95 })
    .toFile(join(out, `${name}.webp`));
}

await browser.close();
