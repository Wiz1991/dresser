import type { Page } from '@playwright/test';
import { button, giveName, mainView, undo } from './support/controls.ts';
import { getDressed } from './support/outfits.ts';
import { CLOTHES } from './support/sample.ts';
import { openScreen } from './support/screens.ts';
import { expect, test } from './support/test.ts';
import { WORDS } from './support/words.ts';

const outfitButton = (page: Page, name: string) => button(mainView(page), new RegExp(`^${name}`));

async function openOutfit(page: Page, name: string) {
  await openScreen(page, 'wardrobe-outfits');
  await outfitButton(page, name).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
}

test('wear a saved outfit', async ({ page, dresser }) => {
  const { outfits } = await dresser.state();
  const office = outfits.find(outfit => outfit.name === 'Office')!;

  await openOutfit(page, 'Office');
  await button(page, WORDS.item.wearToday).click();

  const wearing = await dresser.until(state => state.wearing);
  expect(wearing.ids.toSorted()).toEqual(office.ids.toSorted());
});

test('an outfit with a piece in the laundry says which, and is not offered to wear', async ({
  page,
  dresser,
}) => {
  const { navyJumper, cableJumper, hoodie, blueShirt } = CLOTHES;

  await dresser.call('POST', '/api/laundry/basket', {
    ids: [navyJumper, cableJumper, hoodie, blueShirt],
    on: true,
  });

  const { items, outfits } = await dresser.state();
  const dirty = items.filter(item => item.status !== 'ready').map(item => item.id);
  const outfit = outfits.find(({ ids }) => ids.some(id => dirty.includes(id)))!;

  await openScreen(page, 'wardrobe-outfits');
  await expect(outfitButton(page, outfit.name)).toContainText(/in laundry/i);

  await openOutfit(page, outfit.name);
  await expect(button(page, WORDS.item.wearToday)).toHaveCount(0);
});

test('rename one, delete it, and take that back', async ({ page, dresser }) => {
  await openOutfit(page, 'Dinner');
  await button(page, WORDS.rename).click();
  await giveName(page, 'Late dinner');
  await dresser.until(({ outfits }) => outfits.some(({ name }) => name === 'Late dinner'));

  await button(page, WORDS.delete).click();
  await dresser.until(({ outfits }) => !outfits.some(({ name }) => name === 'Late dinner'));

  await undo(page);
  await dresser.until(({ outfits }) => outfits.some(({ name }) => name === 'Late dinner'));
});

test('change the pieces of one, after another piece of it was deleted', async ({
  page,
  dresser,
}) => {
  const { items, outfits } = await dresser.state();
  const before = outfits.find(({ name }) => name === 'Office')!;
  const [deleted, ...left] = before.ids;
  await dresser.call('DELETE', `/api/items/${deleted}`);
  const out = items.find(({ id }) => id === left[0])!;
  const added = items.find(({ id, name }) => id === CLOTHES.hoodie && name)!;
  expect(before.ids).not.toContain(added.id);
  const sheet = page.getByRole('dialog', { name: 'Change Office' });

  await openOutfit(page, 'Office');
  await button(page, WORDS.change).click();
  await expect(sheet).toContainText(`${left.length} selected`);
  await button(sheet, new RegExp(`^${out.name}`)).click();
  await button(sheet, new RegExp(`^${added.name}`)).click();
  await button(sheet, WORDS.save).click();

  await expect(sheet).toBeHidden();

  const state = await dresser.untilState(({ outfits }) =>
    outfits.find(({ id }) => id === before.id)!.ids.includes(added.id),
  );
  const { ids } = state.outfits.find(({ id }) => id === before.id)!;
  expect(ids.toSorted()).toEqual([...left.slice(1), added.id].toSorted());
  await expect(page.getByRole('heading', { name: 'Office', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: added.name }).first()).toBeVisible();
});

test('save what is worn today', async ({ page, dresser }) => {
  await openScreen(page, 'today');
  await getDressed(page);
  const wearing = await dresser.until(state => state.wearing);

  await button(page, WORDS.saveOutfit).click();
  await giveName(page, 'Thursday');

  const saved = await dresser.until(({ outfits }) =>
    outfits.find(({ name }) => name === 'Thursday'),
  );

  expect(saved.ids.toSorted()).toEqual(wearing.ids.toSorted());
});

test('make a new outfit from the rows: lock the trousers, shuffle, and wear it', async ({
  page,
  dresser,
}) => {
  const NEW = WORDS.newOutfit;
  const rowOf = (name: string) =>
    page.getByRole('list', { name: NEW.clothes }).getByRole('listitem', { name, exact: true });
  const shownIn = (name: string) => rowOf(name).locator('button[aria-pressed=true]').first();
  const findName = (name: string) => shownIn(name).getAttribute('aria-label');

  await openScreen(page, 'wardrobe-outfits');
  await page.getByRole('link', { name: NEW.make }).click();
  await expect(page.getByRole('heading', { name: NEW.make })).toBeVisible();

  await test.step('another pair of trousers with a tap', async () => {
    const before = await findName(NEW.trousers);
    const other = rowOf(NEW.trousers).locator('ul button[aria-pressed=false]').first();
    const chosen = (await other.getAttribute('aria-label'))!;

    await other.click();
    await expect(shownIn(NEW.trousers)).toHaveAttribute('aria-label', chosen);
    expect(chosen).not.toBe(before);
  });

  await test.step('they stay when the rest is shuffled', async () => {
    const trousers = (await findName(NEW.trousers))!;
    const lock = button(page, NEW.keepTrousers);

    await lock.click();
    await expect(lock).toHaveAttribute('aria-pressed', 'true');
    await button(page, NEW.shuffle).click();
    await expect(shownIn(NEW.trousers)).toHaveAttribute('aria-label', trousers);
  });

  await test.step('wear it', async () => {
    const trousers = await findName(NEW.trousers);

    await button(page, WORDS.wearThis).click();
    const { items, wearing } = await dresser.untilState(state => !!state.wearing);
    const worn = items.filter(({ id }) => wearing!.ids.includes(id));

    expect(worn.map(({ name }) => name)).toContain(trousers);
    await expect(page).toHaveURL(/#today/);
  });
});

test.describe('New outfit without clothes', () => {
  test.use({ begin: 'empty' });

  test('leads to Add, and to Laundry when nothing is clean', async ({ page, dresser }) => {
    await dresser.call('PATCH', '/api/settings', { onboarded: true });
    await openScreen(page, 'make');
    await expect(mainView(page)).toContainText('No clothes yet');
    await expect(mainView(page).getByRole('link', { name: 'Add clothes' })).toBeVisible();

    const tee = { type: 'tee', name: 'Plain tee', hex: '#111111', status: 'basket' };
    await dresser.call('POST', '/api/items', tee);
    await page.reload();
    await expect(mainView(page)).toContainText('Nothing clean');
    await expect(mainView(page).getByRole('link', { name: 'Laundry' })).toBeVisible();
  });
});
