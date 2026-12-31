import { expect, type Page } from '@playwright/test';
import { mainView } from './controls.ts';
import { WORDS } from './words.ts';

export async function openScreen(page: Page, screen: string) {
  await page.goto(`/#${screen}`);
  const view = mainView(page);
  await expect(view).toBeVisible();
  await expect(page.locator('main#view .spinrow, .fullmsg')).toHaveCount(0);
  await expect(view.getByRole('heading').first()).toBeVisible();
}

export const openItem = (page: Page, id: string) => openScreen(page, `item-${id}`);

export async function openPlan(page: Page, id: string) {
  await openScreen(page, 'today');

  await expect(page.locator('nav [aria-current=page]').filter({ visible: true })).toHaveText(
    /Today/,
  );

  await page.goto(`/#plan-${id}`);
  await expect(page.getByRole('group', { name: WORDS.outfits, exact: true })).toBeVisible();
}

export const waitForServiceWorker = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(async () => {
        const { active } = await navigator.serviceWorker.ready;
        return active?.state;
      }),
    )
    .toBe('activated');

export const waitUntilKept = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(async () => {
        const paths = ['/api/state', '/api/session'];
        const kept = await Promise.all(paths.map(path => caches.match(path)));
        return kept.every(Boolean);
      }),
    )
    .toBe(true);
