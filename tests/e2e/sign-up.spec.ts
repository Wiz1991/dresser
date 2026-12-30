import { signInBrowser } from './support/devices.ts';
import { openScreen } from './support/screens.ts';
import { expect, test } from './support/test.ts';

const BEN = 'ben@example.com';

test.use({
  env: {
    ALLOWED_EMAILS: BEN,
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'secret',
    SIGN_UP: 'open',
    TERMS_URL: 'https://komoda.test/terms',
    PRIVACY_URL: 'https://komoda.test/privacy',
  },
});

test('somebody who signs up says their age, agrees, and decides about photos and colours', async ({
  page,
  dresser,
  browser,
  problems,
}, testInfo) => {
  test.slow();
  problems.allow(/failed|console|50\d|403/);
  const cookie = await dresser.signIn(BEN);
  await dresser.call('PATCH', '/api/settings', { onboarded: true, name: 'Ben' }, cookie);
  await dresser.makeSignedUp(BEN);
  dresser.options.env = { ...dresser.options.env, ALLOWED_EMAILS: '' };
  await dresser.replace();

  const context = await browser.newContext({ ...testInfo.project.use, baseURL: dresser.url });
  await signInBrowser(context, Object.assign(Object.create(dresser), { cookie }));
  const ben = await context.newPage();

  await test.step('nothing opens before age and terms', async () => {
    await ben.goto('/#wardrobe');
    const create = ben.getByRole('button', { name: 'Create account' });
    await expect(create).toBeDisabled();
    await expect(ben.getByRole('link', { name: 'privacy policy' })).toBeVisible();
    await ben.getByRole('checkbox', { name: 'I am 18 or older' }).click();
    await expect(create).toBeDisabled();
    await ben.getByText('I agree to the').click({ position: { x: 5, y: 5 } });
    await create.click();
    await expect(ben.locator('main#view.v-wardrobe')).toBeVisible();
  });

  await test.step('a colour needs a yes, once', async () => {
    await openScreen(ben, 'you-style');
    await ben.getByRole('button', { name: 'Change', exact: true }).click();
    const skin = ben.getByRole('group', { name: 'Skin' }).getByRole('button').first();
    await skin.click();
    await expect(ben.getByRole('dialog')).toContainText('Keep your photos and colours?');
    await ben.getByRole('button', { name: 'Yes, keep them' }).click();
    await expect(skin).toHaveAttribute('aria-pressed', 'true');
    await ben.getByRole('button', { name: 'Done' }).click();
  });

  const backup = await fetch(`${dresser.url}/api/export`, { headers: { cookie } });
  const buffer = Buffer.from(await backup.arrayBuffer());

  await test.step('the yes can be taken back', async () => {
    await openScreen(ben, 'you-account');
    await expect(ben.getByRole('link', { name: 'Privacy policy' })).toBeVisible();
    await ben.getByRole('button', { name: 'Withdraw and delete' }).click();
    const sheet = ben.getByRole('dialog');
    await expect(sheet).toContainText('Backups on the server keep a copy');
    await sheet.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(ben.getByRole('button', { name: 'Withdraw and delete' })).toBeHidden();
    const { settings } = await dresser.call('GET', '/api/state', undefined, cookie);
    expect(settings.look.skin).toBeUndefined();
  });

  await test.step('a backup with colours needs a yes, then it is restored', async () => {
    await openScreen(ben, 'you-data');
    await ben.getByRole('button', { name: 'Restore backup' }).click();
    const file = { name: 'komoda.zip', mimeType: 'application/zip', buffer };
    await ben.getByLabel('Backup file').setInputFiles(file);
    await ben.getByRole('button', { name: 'Replace' }).click();
    await ben.getByRole('button', { name: 'Yes, keep them' }).click();
    await expect(ben.getByRole('dialog')).toBeHidden();
    const { settings } = await dresser.call('GET', '/api/state', undefined, cookie);
    expect(settings.look.skin).toBeTruthy();
  });

  await test.step('the owner sees them and can remove them', async () => {
    await openScreen(page, 'you-account');
    await page.getByRole('button', { name: `Remove ${BEN}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Removed people' })).toBeVisible();
    await ben.reload();
    await expect(ben.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  });

  await context.close();
});
