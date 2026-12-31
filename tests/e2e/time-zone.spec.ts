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

const listZones = async (dresser: Dresser) => {
  const [_fromSignIn, ...later] = (await dresser.state()).zones ?? [];
  return later.map(({ zone }) => zone);
};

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

test('a wall that starts by itself does not call its person home, and dates like its clock', async ({
  browser,
  dresser,
}) => {
  const wall = await openIn(browser, dresser, 'Pacific/Pago_Pago');
  await expect.poll(() => listZones(dresser)).toEqual(['Pacific/Pago_Pago']);

  await dresser.change('POST', '/api/zone', { zone: 'Pacific/Kiritimati' });
  await wall.evaluate(() => sessionStorage.setItem('dresser:unattended', '1'));
  await wall.goto('/#wall');
  await wall.reload();
  await wall.getByRole('button', { name: 'Wake' }).or(wall.locator('header')).click();

  const today = new Date()
    .toLocaleDateString('en-GB', {
      timeZone: 'Pacific/Kiritimati',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    })
    .replace(',', '');

  await expect(wall.locator('header').getByText(today)).toBeVisible();
  expect(await listZones(dresser)).toEqual(['Pacific/Pago_Pago', 'Pacific/Kiritimati']);

  await wall.context().close();
});

test('a phone without a connection keeps the moment it arrived', async ({ browser, dresser }) => {
  const page = await openIn(browser, dresser, 'Asia/Tokyo');
  await expect.poll(() => listZones(dresser)).toEqual(['Asia/Tokyo']);
  await dresser.change('POST', '/api/zone', { zone: 'Europe/Paris' });

  const arrived = Date.now();
  await page.waitForTimeout(3000);
  const reloaded = Date.now();

  await page.evaluate(
    from => localStorage.setItem('dresser:moved', JSON.stringify({ zone: 'Asia/Tokyo', from })),
    arrived,
  );

  await page.reload();
  await expect.poll(() => listZones(dresser)).toEqual(['Asia/Tokyo', 'Europe/Paris', 'Asia/Tokyo']);
  expect((await dresser.state()).zones!.at(-1)!.from).toBeLessThan(reloaded);

  await page.context().close();
});
