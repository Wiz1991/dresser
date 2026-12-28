import { expect, type Page } from '@playwright/test';
import { button } from './controls.ts';
import type { Dresser } from './dresser.ts';
import { WORDS } from './words.ts';

export async function makePairingCode(dresser: Dresser, cookie?: string): Promise<string> {
  const { code } = await dresser.call('POST', '/api/tablets/code', undefined, cookie);
  return code;
}

export const pairingCodeBox = (page: Page) =>
  page.getByRole('textbox', { name: WORDS.signIn.pairingCode });

export async function enterPairingCode(page: Page, code: string) {
  await pairingCodeBox(page).fill(code);
  await button(page, WORDS.signIn.connect).click();
}

export async function pairFromSignIn(page: Page, code: string) {
  await page.goto('/');
  await button(page, WORDS.signIn.asTablet).click();
  await enterPairingCode(page, code);
}

export async function openTabletMenu(page: Page) {
  await button(page, WORDS.tablet.clock).click();
  const menu = page.getByRole('dialog', { name: 'This tablet' });
  await expect(menu).toBeVisible();
  return menu;
}

export async function tabletCookie(page: Page) {
  const cookies = await page.context().cookies();
  const cookie = cookies.find(({ name }) => name === 'dresser_wall')!;
  return `dresser_wall=${cookie.value}`;
}
