import { DAY } from '@komoda/domain/time.ts';
import type { Page } from '@playwright/test';
import { button, exactButton, mainView } from './support/controls.ts';
import { openSignedOutDevice } from './support/devices.ts';
import type { Dresser } from './support/dresser.ts';
import { CLOTHES } from './support/sample.ts';
import { openItem, openPlan, openScreen } from './support/screens.ts';
import { makePairingCode, openTabletMenu, pairFromSignIn } from './support/tablet.ts';
import { expect, test } from './support/test.ts';
import { WORDS } from './support/words.ts';

const PHONE = { width: 390, height: 844 };
const NARROW_PHONE = { width: 320, height: 568 };
const SIDEWAYS_PHONE = { width: 844, height: 390 };
const SMALL_TABLET = { width: 1024, height: 600 };
const LONG_PLACE = 'Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch';

async function openNewOutfit(page: Page) {
  await page.goto('/#make');
  await expect(exactButton(page, WORDS.newOutfit.shuffle)).toBeVisible();
}

const widthOf = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

async function useLargeLetters(page: Page) {
  const session = await page.context().newCDPSession(page);
  const fontSizes = { standard: 32, fixed: 26 };
  await session.send('Page.setFontSizes', { fontSizes });
}

const findOverlaps = (page: Page) =>
  page.evaluate(() => {
    const buttons = [
      ...document.querySelectorAll<HTMLElement>(
        '#bar button:not([role=tab]), #bar a, #dock button',
      ),
    ]
      .filter(element => element.checkVisibility())
      .map(element => ({
        name: element.ariaLabel ?? element.innerText,
        box: element.getBoundingClientRect(),
      }));

    return buttons.flatMap(({ name, box }, index) =>
      buttons
        .slice(index + 1)
        .filter(({ box: other }) => {
          const width = Math.min(box.right, other.right) - Math.max(box.left, other.left);
          const height = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top);
          return width > 6 && height > 6;
        })
        .map(other => `${name} and ${other.name}`),
    );
  });

test('letters of twice the size leave everything in reach', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can change the default letters');
  await page.setViewportSize(PHONE);
  await useLargeLetters(page);

  const check = async (screen: string) => {
    expect.soft(await widthOf(page), `width of ${screen}`).toBeLessThanOrEqual(PHONE.width);
    expect.soft(await findOverlaps(page), `buttons on ${screen}`).toEqual([]);
  };

  for (const screen of ['today', 'wardrobe', 'plan', 'you-general', 'wall']) {
    await openScreen(page, screen);
    await check(screen);
  }

  await openNewOutfit(page);
  await check('make');
});

test('forced colours show what is on and what is chosen', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright cannot force colours in WebKit');
  await page.emulateMedia({ forcedColors: 'active' });
  await openScreen(page, 'you-general');

  const theme = page.getByRole('group', { name: 'Theme' });
  await expect(exactButton(theme, 'System')).toHaveCSS('outline-style', 'solid');
  await expect(exactButton(theme, 'Dark')).toHaveCSS('outline-style', 'none');

  const thumb = page.getByRole('switch').first().locator('span').first();
  const track = page.getByRole('switch').first();

  const [thumbColour, trackColour] = await Promise.all(
    [thumb, track].map(part => part.evaluate(node => getComputedStyle(node).backgroundColor)),
  );

  expect(thumbColour).not.toBe(trackColour);
});

test('black clothes have an outline with high contrast in dark', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright cannot force colours in WebKit');
  await page.emulateMedia({ forcedColors: 'active', colorScheme: 'dark' });
  await openScreen(page, 'wardrobe');

  const picture = page.locator('.drawn-garment, .garment').first();
  await expect(picture).toHaveCSS('filter', /drop-shadow\(rgb\(255, 255, 255\) 0px 0px 1px\)/);
});

test('a trip can be planned on a narrow phone', async ({ page }) => {
  await page.setViewportSize(NARROW_PHONE);
  await openScreen(page, 'plan');
  await expect(exactButton(mainView(page), 'Trip')).toBeVisible();
});

test('a name from right to left is shortened at its end', async ({ page, dresser }) => {
  const name = 'قميص أبيض من القطن المصري الطويل جدا';
  await dresser.call('PATCH', `/api/items/${CLOTHES.stripedTee}`, { name });
  await page.setViewportSize(PHONE);
  await openItem(page, CLOTHES.stripedTee);

  const title = page.getByRole('heading', { name });
  await expect(title).toHaveCSS('direction', 'rtl');
  await expect(title).toHaveCSS('text-align', 'left');
});

async function planLongPlace(dresser: Dresser) {
  const { now } = await dresser.call('GET', '/api/state');
  const at = now + DAY;

  const { data: plan } = await dresser.change('POST', '/api/plans', {
    title: 'Dinner',
    occ: 'smart',
    at,
    place: LONG_PLACE,
  });

  await dresser.call('POST', '/api/trips', { place: LONG_PLACE, from: at + DAY, days: 3 });
  return plan;
}

test('a long word breaks instead of widening the page', async ({ page, dresser }) => {
  const plan = await planLongPlace(dresser);
  await page.setViewportSize(PHONE);

  await openScreen(page, 'plan');
  const trips = page.getByRole('list', { name: 'Trips' });
  await expect(trips.getByText(LONG_PLACE)).toBeVisible();
  expect(await widthOf(page)).toBeLessThanOrEqual(PHONE.width);

  await openPlan(page, plan.id);
  const place = page.getByRole('dialog').getByText(LONG_PLACE);
  expect(await place.evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
});

test('all keys for the code fit on a small tablet', async ({ browser, dresser }, testInfo) => {
  const tablet = await openSignedOutDevice(browser, dresser, testInfo, {
    viewport: SMALL_TABLET,
    hasTouch: true,
  });

  await pairFromSignIn(tablet, await makePairingCode(dresser));
  const menu = await openTabletMenu(tablet);
  await button(menu, WORDS.tablet.addPerson).click();
  await expect(exactButton(tablet, 'OK')).toBeInViewport({ ratio: 1 });
});

test('a sideways phone keeps room for the rows of a new outfit', async ({ page }) => {
  await page.setViewportSize(SIDEWAYS_PHONE);
  await openNewOutfit(page);

  const shuffle = await exactButton(page, WORDS.newOutfit.shuffle).boundingBox();
  const wear = await exactButton(page, WORDS.wearThis).boundingBox();
  expect(wear!.y).toBe(shuffle!.y);
});
