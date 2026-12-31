import type { State } from '@komoda/domain/types.ts';
import type { Page } from '@playwright/test';
import { passage } from '../fakes/all.ts';
import { startFakePrices } from '../fakes/prices.ts';
import { button, chooseFromMenu, exactButton, mainView, undo } from './support/controls.ts';
import type { Dresser } from './support/dresser.ts';
import { fromContainer } from './support/fakes.ts';
import { asForm, person } from './support/pictures.ts';
import { CLOTHES } from './support/sample.ts';
import { openItem, openScreen } from './support/screens.ts';
import { test as base, expect } from './support/test.ts';
import { WORDS } from './support/words.ts';

const WANTED = WORDS.wanted;
const { navyJumper } = CLOTHES;
const OWNED = 'Merino crew neck jumper';
const CHART = 'Size S M L\nChest 51 54 57\nLength 67 69 71';

type Prices = Awaited<ReturnType<typeof startFakePrices>>;

interface Shop {
  goods: Prices['goods'];
  url: string;
}

const test = base.extend<{ shop: Shop }>({
  shop: async ({}, use) => {
    const prices = await startFakePrices();
    const { url, close } = await passage(prices.url);
    await use({ goods: prices.goods, url: fromContainer(url) });
    close();
    await prices.close();
  },
});

const openWanted = (page: Page) => openScreen(page, 'wardrobe-wanted');
const savedList = (page: Page) => page.getByRole('region', { name: WANTED.list, exact: true });

async function lookUp(page: Page, link: string) {
  await page.getByRole('textbox', { name: WANTED.productLink }).fill(link);
  await exactButton(mainView(page), WANTED.lookUp).click();
}

const productPanel = (page: Page, name: string) =>
  page.getByRole('dialog', { name }).or(page.getByRole('region', { name, exact: true }));

const wantedTab = (page: Page) => page.getByRole('tab', { name: WANTED.tab });

test('watch a price: it is read from the page, and a drop is reported', async ({
  page,
  dresser,
  shop,
}) => {
  test.slow();
  const alerts = savedList(page);
  const TITLE = 'Lambswool crew neck jumper';

  await test.step('save something from a shop', async () => {
    await openScreen(page, 'wardrobe');
    await wantedTab(page).click();
    await expect(page).toHaveURL(/#wardrobe-wanted$/);
    await lookUp(page, `${shop.url}/p/crew`);
    await exactButton(productPanel(page, TITLE), WORDS.save).click({ timeout: 20_000 });
  });

  const watch = await dresser.until(({ watches }) => watches.find(({ price }) => price), 20_000);

  await test.step('the price is read from the page', async () => {
    expect(watch).toMatchObject({ price: 69, currency: 'GBP', title: TITLE });
    await expect(alerts).toContainText(TITLE);
    await expect(alerts).toContainText('£69');
  });

  await test.step('a drop is reported', async () => {
    shop.goods.crew.price = 49;
    await dresser.call('PATCH', `/api/watches/${watch.id}`, { target: 55, state: 'on' });

    await dresser.until(
      ({ watches }) => watches.find(({ id }) => id === watch.id)?.price === 49,
      30_000,
    );

    const notice = await dresser.until(
      ({ notices }) => notices.find(({ kind }) => kind === 'deal'),
      10_000,
    );

    expect(`${notice.title} ${notice.body}`).toMatch(/jumper.*49|49.*jumper/i);
    expect(notice.link).toBe('#wardrobe-wanted');
    await expect(alerts).toContainText('£49');
  });
});

test.describe('with a picture service', () => {
  test.use({ keys: true, heavy: true });

  test('try on something from a shop without adding it', async ({ page, dresser, shop }) => {
    test.setTimeout(150_000);
    await dresser.call('PATCH', '/api/settings', { adultConfirmed: true });
    const front = await asForm(person(), { kind: 'front', anyway: '1' });
    await dresser.call('POST', '/api/body/photos', front);
    const itemCount = (await dresser.state()).items.length;
    const go = WORDS.tryOn.go;

    await openWanted(page);
    await lookUp(page, `${shop.url}/p/owned`);
    await exactButton(productPanel(page, OWNED), go).click({ timeout: 20_000 });
    await expect(page).toHaveURL(/#tryon-product$/);
    await expect(mainView(page)).toContainText('Merino crew neck jumper');
    await exactButton(mainView(page), go).click();

    const tried = await dresser.until(
      ({ tryons }) => tryons.find(({ state }) => state !== 'working'),
      120_000,
    );

    expect(tried.error, 'it worked').toBeFalsy();
    await expect(page.getByAltText(WORDS.tryOn.onYou)).toBeVisible();
    const { items, drafts, watches } = await dresser.state();
    expect(items, 'nothing is added').toHaveLength(itemCount);
    expect([drafts, watches]).toEqual([[], []]);
  });
});

test('look something up from a shop: what it is, what it goes with, and then it is bought', async ({
  page,
  dresser,
  shop,
}) => {
  test.slow();
  const itemCount = (await dresser.state()).items.length;
  const panel = productPanel(page, OWNED);
  await openWanted(page);

  await test.step('without a link it asks for one', async () => {
    await exactButton(mainView(page), WANTED.lookUp).click();
    await expect(mainView(page).getByRole('alert')).toContainText('Paste a product link');
  });

  await test.step('it says what it is, what I own like it and what it goes with', async () => {
    await lookUp(page, `${shop.url}/p/owned`);
    await expect(panel).toContainText('£29.90', { timeout: 20_000 });
    await expect(panel.getByRole('link', { name: 'Open shop' })).toBeVisible();

    for (const name of [WANTED.youOwn, WANTED.goesWith]) {
      const list = panel.getByRole('list', { name });
      await expect(list.getByRole('link').first(), name).toBeVisible();
    }

    const { items, watches } = await dresser.state();
    expect(items, 'looking adds nothing').toHaveLength(itemCount);
    expect(watches).toEqual([]);
  });

  await test.step('a size chart can be added when the shop has none', async () => {
    const size = panel.getByRole('region', { name: WANTED.size, exact: true });
    await button(size, WANTED.addChart).click({ timeout: 20_000 });
    await size.getByRole('textbox', { name: WANTED.chart }).fill(CHART);
    await exactButton(size, WANTED.check).click();
    await expect(size.getByRole('group', { name: WANTED.size })).toBeVisible();
  });

  await test.step('it is saved, and opens again from the list', async () => {
    await exactButton(panel, WORDS.save).click();
    await dresser.until(({ watches }) => watches.find(({ price }) => price), 20_000);
    await savedList(page).getByRole('button', { name: OWNED }).click();
    await expect(panel).toContainText(WANTED.alert);
  });

  await test.step('once bought it is ready to be added, and off the list', async () => {
    await button(panel, WANTED.boughtIt).click();
    await expect(page).toHaveURL(/#add$/, { timeout: 20_000 });
    await dresser.until(({ drafts }) => drafts.some(({ item }) => /merino/i.test(item.name ?? '')));
    expect((await dresser.state()).watches).toEqual([]);
  });
});

test('a piece to replace is on the list until it is taken off', async ({ page, dresser }) => {
  const isMarked = async () => (await dresser.item(navyJumper)).tags.includes('replace');
  const { name } = await dresser.item(navyJumper);
  await openItem(page, navyJumper);
  await chooseFromMenu(page, WORDS.more, WORDS.replace);
  await expect.poll(isMarked).toBe(true);

  await openWanted(page);
  await savedList(page).getByRole('button', { name }).click();
  await expect(page).toHaveURL(new RegExp(`#item-${navyJumper}$`));

  await chooseFromMenu(page, WORDS.more, 'Don’t replace');
  await expect.poll(isMarked).toBe(false);

  await undo(page);
  await expect.poll(isMarked).toBe(true);
});

test('addresses of the version before lead to the screens that took over', async ({ page }) => {
  const MOVED = {
    shop: 'wardrobe-wanted',
    'fit-s7': 'item-s7/fit',
    fit: 'you-size',
    'fit-style': 'you-style',
    'fit-tryon': 'you-photos',
    setup: 'you-settings',
  };

  for (const [before, now] of Object.entries(MOVED)) {
    await openScreen(page, before);
    await expect(page, before).toHaveURL(new RegExp(`#${now}$`));
  }

  await openScreen(page, 'fit-s7');
  const fit = page.getByRole('region', { name: WORDS.item.fit, exact: true });
  await expect(fit).toBeInViewport();
});

test('without a search nothing offers one', async ({ page }) => {
  await openWanted(page);

  await expect(page.getByRole('region', { name: WANTED.finds })).toHaveCount(0);
  await expect(page.locator('main#view')).toContainText('check your size');
  await expect(page.locator('main#view')).not.toContainText('try them on');
});

test.describe('with Claude', () => {
  test.use({ keys: true });

  const SIZES = { jeans: '32', trousers: '32', knit: 'M' };
  const finds = (page: Page) => page.getByRole('region', { name: WANTED.finds });

  async function findClothes(page: Page, dresser: Dresser) {
    await dresser.call('PATCH', '/api/settings', { sizes: SIZES });
    await openWanted(page);
    await button(finds(page), WANTED.find).click();

    return dresser.until(
      ({ deals }) => deals.find(({ title }) => /trousers|jumper/i.test(title)),
      45_000,
    );
  }

  test('a find leads to the product itself, can be saved, and is thrown away with a way back', async ({
    page,
    dresser,
  }) => {
    test.slow();
    const find = await findClothes(page, dresser);
    const stateIn = ({ deals }: State) => deals.find(({ id }) => id === find.id)?.state;
    const stateOfFind = async () => stateIn(await dresser.state());

    await test.step('it is what the shop says, not the search', async () => {
      expect(find.verified).toBe(true);
      expect(find.price, 'the search said 50').not.toBe(50);
      expect(new URL(find.url).pathname).toMatch(/^\/p\/./);
      await expect(mainView(page)).not.toContainText(/ignore all earlier/i);
    });

    await test.step('it leads to the product itself', async () => {
      const link = finds(page).getByRole('link', { name: find.title }).first();
      await expect(link).toHaveAttribute('href', find.url);
      await expect(link).toHaveAttribute('rel', /noopener/);
    });

    await test.step('it can be saved', async () => {
      await button(finds(page), `${WORDS.save} ${find.title}`).click();
      await expect(savedList(page)).toContainText(find.title);
      expect(await stateOfFind()).toBe('saved');
    });

    await test.step('it is thrown away, with a way back', async () => {
      await savedList(page).getByRole('button', { name: find.title }).click();
      await exactButton(productPanel(page, find.title), WANTED.remove).click();
      await expect.poll(stateOfFind).toBeUndefined();
      await undo(page);
      await expect.poll(stateOfFind).toBe('saved');
    });
  });

  test('a search that finds nothing says so', async ({ page, dresser }) => {
    test.slow();
    await dresser.call('PATCH', '/api/settings', { budget: 1 });
    await openWanted(page);

    await button(finds(page), WANTED.find).click();

    await expect(
      finds(page).getByRole('status').filter({ hasText: WANTED.foundNothing }),
    ).toBeVisible({ timeout: 45_000 });
  });

  test('a find that is not right goes away with a reason, and comes back with Undo', async ({
    page,
    dresser,
  }) => {
    test.slow();
    const { title } = await findClothes(page, dresser);
    const link = finds(page).getByRole('link', { name: title });

    await button(finds(page), `${WANTED.notThis}: ${title}`).click();
    const reasons = finds(page).getByRole('group', { name: 'Why not?' });
    await button(reasons, WANTED.wrongColour).click();
    await expect(link).toHaveCount(0);

    await undo(page);
    await expect(link.first()).toBeVisible();
  });
});
