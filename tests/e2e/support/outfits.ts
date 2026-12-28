import { expect, type Locator, type Page } from '@playwright/test';
import { button, exactButton, type Place } from './controls.ts';
import { type StyleName, WORDS } from './words.ts';

const TAB_WORDS = { home: WORDS.home, out: WORDS.goingOut };

export const stageTab = (place: Place, tab: 'home' | 'out') =>
  button(
    place.getByRole('group', { name: WORDS.whatToWear, exact: true }),
    new RegExp(`^${TAB_WORDS[tab]}(,|$)`),
  );

export const styleSelect = (page: Page) =>
  stage(page).getByRole('combobox', { name: WORDS.style, exact: true });

export async function goOut(page: Page) {
  const out = stageTab(page, 'out');

  if ((await out.getAttribute('aria-pressed')) !== 'true') {
    await out.click();
  }

  await expect(styleSelect(page)).toBeVisible();
}

export async function chooseLook(page: Page, name: string) {
  await goOut(page);
  await styleSelect(page).click();
  await page.getByRole('option', { name, exact: true }).click();
  await expect(page.getByRole('option')).toHaveCount(0);
  await expect(styleSelect(page)).toHaveText(name);
}

export const chooseStyle = (page: Page, style: StyleName) => chooseLook(page, WORDS.styles[style]);

export const stage = (page: Page) =>
  page.getByRole('region', { name: WORDS.whatToWear, exact: true });

export const wearThis = (page: Page) => exactButton(page, WORDS.wearThis);
export const backHome = (page: Page) => exactButton(page, WORDS.backHome);

export const changeButton = (page: Page, name: string) => button(page, `${WORDS.change} ${name}`);
export const changeButtons = (place: Place) => button(place, new RegExp(`^${WORDS.change} `));

export const namesOfPieces = (place: Place) =>
  changeButtons(place).evaluateAll(buttons =>
    buttons.map(piece => piece.getAttribute('aria-label')!.replace(/^\S+ /, '')),
  );

export const otherPieceIn = (sheet: Locator) =>
  sheet.locator('button:has(img):not([aria-pressed=true]):not([disabled])').first();

export async function getDressed(page: Page, style: StyleName = 'casual') {
  await chooseStyle(page, style);
  await wearThis(page).click();
}

export async function comeHome(page: Page, change?: (sheet: Locator) => Promise<unknown>) {
  await backHome(page).click();
  const sheet = page.getByRole('dialog', { name: WORDS.backHome });
  await expect(sheet).toBeVisible();
  await change?.(sheet);
  await exactButton(sheet, WORDS.done).click();
  await expect(sheet).toBeHidden();
}

export const sortingButton = (sheet: Locator, name: string, to: 'keep' | 'toLaundry') =>
  exactButton(sheet.getByRole('group', { name, exact: true }), WORDS[to]);

export const laundryButton = (place: Place, name: string) => exactButton(place, `${name}: laundry`);
