import type { Browser } from '@playwright/test';
import { signInBrowser } from './support/devices.ts';
import type { Dresser } from './support/dresser.ts';
import { openScreen } from './support/screens.ts';
import { expect, test } from './support/test.ts';

async function openIn(browser: Browser, dresser: Dresser, timezoneId: string) {
  const context = await browser.newContext({ timezoneId, baseURL: dresser.url });
  await signInBrowser(context, dresser);
  const page = await context.newPage();
  await openScreen(page, 'today');
  return page;
}

const listZones = async (dresser: Dresser) =>
  (await dresser.state()).zones?.map(({ zone }) => zone) ?? [];

test('the time zone follows the device in use, not one that was left open', async ({
  browser,
  dresser,
}) => {
  const laptop = await openIn(browser, dresser, 'Europe/Paris');
  await expect.poll(() => listZones(dresser)).toEqual(['Europe/Paris']);

  const phone = await openIn(browser, dresser, 'Asia/Tokyo');
  await expect.poll(() => listZones(dresser)).toEqual(['Europe/Paris', 'Asia/Tokyo']);

  await laptop.evaluate(() => dispatchEvent(new Event('online')));
  await laptop.waitForTimeout(1500);
  expect(await listZones(dresser)).toEqual(['Europe/Paris', 'Asia/Tokyo']);

  await laptop.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  await expect
    .poll(() => listZones(dresser))
    .toEqual(['Europe/Paris', 'Asia/Tokyo', 'Europe/Paris']);

  await phone.context().close();
  await laptop.context().close();
});
