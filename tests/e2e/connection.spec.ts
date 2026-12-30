import type { Page } from '@playwright/test';
import { button, exactButton, mainView, toast } from './support/controls.ts';
import { asFile, garment } from './support/pictures.ts';
import { CLOTHES } from './support/sample.ts';
import { openItem, openScreen } from './support/screens.ts';
import { expect, test } from './support/test.ts';
import { WORDS } from './support/words.ts';

test.use({ serviceWorkers: 'block' });

const pressLaundry = (page: Page) =>
  page.locator('button:not([aria-pressed])', { hasText: /^Laundry$/ }).click();

test('every waiting change that is refused is named, until it is dismissed', async ({
  page,
  problems,
}) => {
  problems.allow(/.*/);

  await openScreen(page, 'wardrobe');

  await page.evaluate(() => {
    const waiting = ['Friday', 'Dinner'].map((text, index) => ({
      key: `waiting-change-${index}`,
      at: Date.now(),
      method: 'PATCH',
      url: `/api/outfits/gone-${index}`,
      body: { name: text },
      text,
    }));

    localStorage.setItem('dresser.outbox', JSON.stringify(waiting));
  });

  await page.reload();

  await expect(toast(page)).toContainText('Not saved: Friday. Not saved: Dinner');
  await page.waitForTimeout(8000);
  await expect(toast(page)).toBeVisible();
  await toast(page).locator('[aria-label=Dismiss]').click();
  await expect(toast(page)).toHaveCount(0);
});

test('says when the browser cannot keep what waits', async ({ page, dresser, problems }) => {
  problems.allow(/.*/);
  await dresser.call('POST', '/api/laundry/basket', { ids: [CLOTHES.whiteTee], on: false });

  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem;

    Storage.prototype.setItem = function (key, value) {
      if (key === 'dresser.outbox') {
        throw new DOMException('full', 'QuotaExceededError');
      }

      setItem.call(this, key, value);
    };
  });

  await openItem(page, CLOTHES.whiteTee);
  await page.route(/api\/(piece|laundry)/, route => route.abort());
  await pressLaundry(page);

  await expect(page.getByText(/1 to send · Keep Komoda open/)).toBeVisible();
});

test('a first visit that gets no answer says so', async ({ page, problems }) => {
  problems.allow(/.*/);
  await page.route('**/api/session', () => {});

  await page.goto('/');

  await expect(page.getByText('Can’t connect to Komoda')).toBeVisible({ timeout: 25_000 });
});

test('a photo the server refuses stays, and can be sent again', async ({
  page,
  dresser,
  problems,
}) => {
  problems.allow(/.*/);
  const refusal = { status: 413, contentType: 'text/html', body: '<h1>Too large</h1>' };
  await page.route('**/api/media', route => route.fulfill(refusal));
  await openScreen(page, 'add');

  const refused = page.waitForResponse('**/api/media');
  const files = mainView(page).locator('input[type=file]').first();
  await files.setInputFiles(await asFile('front', garment()));

  await refused;
  await exactButton(page, WORDS.adding.done).click();
  await openScreen(page, 'add');

  await page.unroute('**/api/media');
  await button(page, 'Try again').click();
  await dresser.until(state => state.drafts.length === 1, 30_000);
});
