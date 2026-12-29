import type { Page } from '@playwright/test';
import { button, chooseFromMenu, exactButton, mainView, toast } from './support/controls.ts';
import { itemIn } from './support/dresser.ts';
import { CLOTHES, OFFICE_DAY } from './support/sample.ts';
import { openItem, openPlan, openScreen } from './support/screens.ts';
import { expect, test } from './support/test.ts';
import { WORDS } from './support/words.ts';

const ITEM = WORDS.item;
const BODY = WORDS.body;
const PLAN = WORDS.plan;
const ANSWERS_AFTER = 1200;
const PHONE = { width: 390, height: 844 };
const NOT_A_NUMBER = 'Type a number';

test.use({ serviceWorkers: 'block' });

const garment = CLOTHES.navyJumper;

const notes = (page: Page) => mainView(page).getByLabel(ITEM.notes, { exact: true });
const editForm = (page: Page) => page.getByRole('form', { name: ITEM.edit });

const answerSlowly = (page: Page, address: string) =>
  page.route(address, async route => {
    const isRead = route.request().method() === 'GET';
    await new Promise(resolve => setTimeout(resolve, isRead ? 0 : ANSWERS_AFTER));
    await route.continue();
  });

async function openThenEdit(page: Page) {
  await openItem(page, garment);
  await page.getByRole('link', { name: ITEM.edit, exact: true }).click();
  await expect(editForm(page)).toBeVisible();
}

async function openNewOutfit(page: Page) {
  await openScreen(page, 'wardrobe-outfits');
  await page.getByRole('link', { name: WORDS.newOutfit.make }).click();
  await expect(page.getByRole('list', { name: WORDS.newOutfit.clothes })).toBeVisible();
}

test('what cannot be read is refused in words, and the old value stays', async ({
  page,
  dresser,
}) => {
  const before = await dresser.item(garment);
  await openThenEdit(page);
  const price = editForm(page).getByLabel('Price');
  const link = editForm(page).getByLabel('Link');

  await test.step('a price', async () => {
    for (const typed of ['12 abc', '-5', '20-30']) {
      await price.fill(typed);
      await price.blur();
      await expect(editForm(page).getByRole('alert')).toHaveText(NOT_A_NUMBER);
    }

    await button(editForm(page), WORDS.save).click();
    await expect(editForm(page)).toBeVisible();
    expect((await dresser.item(garment)).price).toBe(before.price);
    await price.fill('49,50');
  });

  await test.step('a link', async () => {
    await exactButton(editForm(page), WORDS.more).click();
    await link.fill('https://ex.com/a b');
    await link.blur();
    await expect(editForm(page).getByRole('alert')).toHaveText('That is not a web address');
    await link.fill('arket.com/jumper');
  });

  await button(editForm(page), WORDS.save).click();
  await expect(editForm(page)).toBeHidden();
  const after = await dresser.item(garment);
  expect([after.price, after.url]).toEqual([49.5, 'https://arket.com/jumper']);
});

test('text that saves itself is also saved by going back', async ({ page, dresser }) => {
  await openScreen(page, 'wardrobe');
  await openItem(page, garment);

  await notes(page).fill('Left cuff mended');
  await page.goBack();
  await dresser.until(state => itemIn(state, garment).notes === 'Left cuff mended');

  await openItem(page, garment);
  await mainView(page).getByLabel(ITEM.addTag).pressSequentially('ski, , trip');
  await page.goBack();
  await dresser.until(state => itemIn(state, garment).tags.join() === 'ski,trip');

  await openScreen(page, 'you-style');
  await page.getByLabel(WORDS.look.born, { exact: true }).fill('1987');
  await page.goBack();
  await dresser.until(state => state.settings.look.born === 1987);
});

test('a time typed for a plan is kept when the plan is closed with Escape', async ({
  page,
  dresser,
}) => {
  await page.setViewportSize(PHONE);
  await openPlan(page, OFFICE_DAY);
  await page.getByLabel(PLAN.time, { exact: true }).fill('23:40');
  await page.keyboard.press('Escape');

  await dresser.until(state => {
    const { at } = state.plans.find(plan => plan.id === OFFICE_DAY)!;
    return new Date(at).toTimeString().startsWith('23:40');
  });
});

test('notes stay in the box while they are saved, and when that fails', async ({
  page,
  dresser,
  problems,
}) => {
  problems.allow(/\b500\b/);
  const address = `**/api/items/${garment}`;
  await openItem(page, garment);

  await test.step('typed on while the first words are saved', async () => {
    await answerSlowly(page, address);
    await notes(page).fill('First');
    await notes(page).blur();
    await notes(page).fill('First and second');
    await dresser.until(state => itemIn(state, garment).notes === 'First');
    await expect(toast(page)).toContainText('Saved');
    await expect(notes(page)).toHaveValue('First and second');
    await notes(page).blur();
    await dresser.until(state => itemIn(state, garment).notes === 'First and second');
    await page.unroute(address);
  });

  await test.step('refused by the server', async () => {
    await page.route(address, route => route.fulfill({ status: 500, json: { error: 'Broken' } }));
    await notes(page).fill('Third');
    await notes(page).blur();
    await expect(toast(page)).toContainText('Broken');
    await expect(notes(page)).toHaveValue('Third');
    await page.unroute(address);
  });
});

test('changes to an item wait for as long as the app is open', async ({ page, dresser }) => {
  const { name } = await dresser.item(garment);
  const nameBox = editForm(page).getByLabel('Name', { exact: true });
  await openThenEdit(page);

  await nameBox.fill('Fisherman jumper');
  await page.goBack();
  await expect(editForm(page)).toBeHidden();
  await page.goForward();
  await expect(nameBox).toHaveValue('Fisherman jumper');

  await exactButton(editForm(page), 'Cancel').click();
  await page.getByRole('link', { name: ITEM.edit, exact: true }).click();
  await expect(nameBox).toHaveValue(name);
});

test('leaving while something is saved does not lead back to it', async ({ page, dresser }) => {
  await answerSlowly(page, `**/api/items/${garment}**`);
  await answerSlowly(page, `**/api/items/${garment}/copy`);

  await test.step('an item', async () => {
    await openThenEdit(page);
    await editForm(page).getByLabel('Name', { exact: true }).fill('Fisherman jumper');
    await button(editForm(page), WORDS.save).click();

    await page.evaluate(() => {
      location.hash = 'laundry';
    });

    await dresser.until(state => itemIn(state, garment).name === 'Fisherman jumper');
    await expect(toast(page)).toContainText('Saved');
    await expect(page).toHaveURL(/#laundry$/);
  });

  await test.step('a copy of it', async () => {
    const { items } = await dresser.state();
    await openItem(page, garment);
    await chooseFromMenu(page, WORDS.more, ITEM.duplicate);

    await page.evaluate(() => {
      location.hash = 'laundry';
    });

    await dresser.until(state => state.items.length > items.length);
    await expect(toast(page)).toContainText('Duplicated');
    await expect(page).toHaveURL(/#laundry$/);
  });
});

test('a style tapped twice is planned once', async ({ page, dresser }) => {
  const { plans } = await dresser.state();
  await answerSlowly(page, '**/api/plans');
  await openPlan(page, OFFICE_DAY);
  await button(page, PLAN.addOutfit).click();
  await exactButton(page, WORDS.styles.casual).dblclick();

  await dresser.until(state => state.plans.length > plans.length);
  await expect(toast(page)).toContainText('Planned');
  expect((await dresser.state()).plans).toHaveLength(plans.length + 1);
});

test('a name can be taken away', async ({ page, dresser }) => {
  await dresser.call('PATCH', '/api/settings', { name: 'Ann' });
  await openScreen(page, 'you-general');
  const name = mainView(page).getByRole('textbox', { name: WORDS.settings.name, exact: true });

  await expect(name).toHaveValue('Ann');
  await name.fill('');
  await name.blur();
  await dresser.until(state => !state.settings.name);
  await expect(name).toHaveValue('');
});

test('a length nobody has is refused with what is possible', async ({ page, dresser }) => {
  const before = (await dresser.state()).settings.body.height;
  await openScreen(page, 'you-size');
  const height = page.getByLabel(BODY.height);

  await height.fill('13');
  await height.press('Enter');
  await expect(page.getByText('Between 135 and 220 cm')).toBeVisible();
  await expect(height).toBeFocused();
  expect((await dresser.state()).settings.body.height).toBe(before);

  await height.fill('181');
  await height.press('Enter');
  await dresser.until(state => state.settings.body.height === 181);
});

test('focus returns to the button that opened the sheet', async ({ page }) => {
  await openNewOutfit(page);
  const save = button(page, WORDS.saveOutfit);
  await save.press('Enter');
  await expect(page.getByRole('dialog').getByRole('textbox')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(save).toBeFocused();
});

test('a new outfit put on while its rows still move', async ({ page, dresser, problems }) => {
  await openNewOutfit(page);
  await expect(button(page, WORDS.wearThis)).toBeEnabled();

  await page.evaluate(() => {
    document.querySelector('main#view ul ul')!.dispatchEvent(new Event('scroll'));
    location.hash = 'today';
  });

  await expect(page.getByRole('heading', { name: 'Today' })).toBeAttached();
  await page.waitForTimeout(ANSWERS_AFTER);
  expect((await dresser.state()).items.length).toBeGreaterThan(0);
  expect(problems.list).toEqual([]);
});

test.describe('the first steps', () => {
  test.use({ begin: 'empty' });

  test('say what is wrong with a length, also when it is folded away', async ({ page }) => {
    await openScreen(page, 'today');
    await exactButton(page, WORDS.firstSteps.later).click();
    await expect(page.getByRole('navigation', { name: WORDS.mainMenu })).toBeVisible();
    await expect(page).toHaveURL(/#today$/);
    await openScreen(page, 'welcome');
    await button(page, WORDS.firstSteps.skip).click();
    const title = mainView(page).getByRole('heading', { level: 1 });
    await expect(title).toContainText(BODY.fit);

    const fold = button(page, 'Measurements');
    const chest = page.getByLabel('Chest, cm');
    await page.getByLabel(BODY.height).fill('1,80');
    await fold.click();
    await chest.fill('20');
    await fold.click();
    await expect(chest).toBeHidden();

    await button(page, BODY.next).click();
    await expect(title).toContainText(BODY.fit);
    await expect(page.getByText('Between 135 and 220 cm')).toBeVisible();
    await expect(chest).toBeVisible();
    await expect(page.getByText('Between 70 and 160 cm')).toBeVisible();
  });
});
