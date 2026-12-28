import { expect, type Locator, type Page } from '@playwright/test';
import { button, exactButton, type Place } from './controls.ts';
import { type StyleName, WORDS } from './words.ts';

export function styleTab(place: Place, style: StyleName | 'home') {
  const label = style === 'home' ? WORDS.home : WORDS.styles[style];
  return button(styleTabs(place), new RegExp(`^${label}(,|$)`));
}

export const styleTabs = (place: Place) =>
  place.getByRole('group', { name: WORDS.whatToWear, exact: true });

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
  await styleTab(page, style).click();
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
