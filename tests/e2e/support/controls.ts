import { expect, type Locator, type Page } from '@playwright/test';
import { WORDS } from './words.ts';

export type Place = Page | Locator;

export const mainView = (page: Page) => page.locator('main#view');

export const button = (place: Place, name: RegExp | string) => place.getByRole('button', { name });

export const exactButton = (place: Place, name: string) =>
  place.getByRole('button', { name, exact: true });

export const waitUntilStill = (page: Page) =>
  page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        ({ playState, effect }) =>
          playState !== 'running' ||
          effect?.getComputedTiming().endTime === Number.POSITIVE_INFINITY,
      ),
  );

export async function chooseFromList(page: Page, list: string, option: string) {
  await page.getByRole('combobox', { name: list }).first().click();
  await waitUntilStill(page);
  await page.getByRole('option', { name: option, exact: true }).click();
}

export async function chooseFromMenu(page: Page, menu: string, entry: string) {
  await exactButton(page, menu).first().click();
  await waitUntilStill(page);
  await page.getByRole('menuitem', { name: entry, exact: true }).click();
}

export async function choosePlace(place: Place, town: string, country: RegExp) {
  await place.getByRole('combobox', { name: /town|city|where|place/i }).fill(town);
  const suggestions = place.getByRole('listbox');
  await suggestions.getByRole('option', { name: country }).first().click();
}

export async function closeSheet(page: Page) {
  const sheet = page.getByRole('dialog');
  if (await sheet.isVisible()) {
    await page.keyboard.press('Escape');
  }

  await expect(sheet).toHaveCount(0);
}

export async function agreeIfAsked(page: Page, name: RegExp) {
  await page.waitForTimeout(500);
  const yes = button(page.getByRole('dialog'), name).last();
  if (await yes.isVisible()) {
    await yes.click();
  }
}

export async function giveName(page: Page, name: string) {
  const box = page.getByRole('dialog').getByRole('textbox', { name: 'Name' });
  await box.fill(name);
  await box.press('Enter');
}

export const toast = (page: Page) => page.locator('#toast');

export async function undo(page: Page) {
  await button(toast(page), WORDS.undo).click();
  await expect(toast(page)).toContainText(/undone/i);
}

export const widthOfPicture = (picture: Locator) =>
  picture.evaluate(async (image: HTMLImageElement) => {
    await image.decode();
    return image.naturalWidth;
  });
