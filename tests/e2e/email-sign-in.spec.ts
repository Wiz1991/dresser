import type { Page } from '@playwright/test';
import { findCode, HUMAN, type SentMail } from '../fakes/cloudflare.ts';
import { openSignedOutDevice } from './support/devices.ts';
import { fakes } from './support/fakes.ts';
import { findFaults } from './support/faults.ts';
import { openScreen } from './support/screens.ts';
import { expect, test } from './support/test.ts';

const PASSWORD = 'seven brown coats';
const NEW_PASSWORD = 'eight brown coats';

const BOT_CHECK = `
  window.turnstile = {
    render: (_place, { callback }) => (setTimeout(() => callback('${HUMAN}')), 'widget'),
    remove: () => {},
    reset: () => {},
  };
  window.onloadTurnstileCallback?.();`;

test.use({
  env: {
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'secret',
    EMAIL_SIGN_IN: 'on',
    MAIL_FROM: 'hello@komoda.test',
    SIGN_UP: 'open',
    TERMS_URL: 'https://komoda.test/terms',
    PRIVACY_URL: 'https://komoda.test/privacy',
    TURNSTILE_SITE_KEY: 'site-key',
    TURNSTILE_SECRET_KEY: 'secret-key',
  },
});

async function readCode(email: string) {
  const answer = await fetch(`${fakes().urls.cloudflare}/mails`);
  return findCode((await answer.json()) as SentMail[], email)!;
}

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

test('somebody signs up with an email address, and later forgets the password', async ({
  browser,
  dresser,
}, testInfo) => {
  test.slow();
  const email = `ben-${testInfo.project.name}-${Date.now()}@example.com`;
  const page = await openSignedOutDevice(browser, dresser, testInfo, {
    serviceWorkers: 'block',
  });

  await page
    .context()
    .route('https://challenges.cloudflare.com/**', route =>
      route.fulfill({ contentType: 'text/javascript', body: BOT_CHECK }),
    );

  const choosePassword = async (password: string) => {
    await page.getByLabel('Email').fill(email);
    await press(page, 'Send code');
    await expect(page.getByRole('status')).toContainText(email);
    await page.getByLabel('Code').fill(await readCode(email));
    await page.getByLabel('New password').fill(password);
    await press(page, 'Continue');
  };

  await test.step('signs up', async () => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    expect(await findFaults(page, 'sign-in')).toEqual([]);
    await press(page, 'Create account');
    await expect(page.getByRole('button', { name: 'Send code' })).toBeEnabled();
    expect(await findFaults(page, 'send-code')).toEqual([]);
    await choosePassword(PASSWORD);
    await page.getByRole('checkbox', { name: 'I am 18 or older' }).click();
    await page.getByText('I agree to the').click({ position: { x: 5, y: 5 } });
    await press(page, 'Create account');
    await expect(page.locator('main#view')).toBeVisible();
  });

  await test.step('signs out and in again', async () => {
    await openScreen(page, 'you-account');
    await expect(page.getByRole('button', { name: 'Change password' })).toBeVisible();
    await press(page, 'Sign out');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill('something else');
    await press(page, 'Sign in');
    await expect(page.getByRole('alert')).toHaveText('Wrong email or password.');
    await page.getByLabel('Password').fill(PASSWORD);
    await press(page, 'Sign in');
    await expect(page.locator('main#view')).toBeVisible();
  });

  await test.step('gets a new password with a code', async () => {
    await openScreen(page, 'you-account');
    await press(page, 'Sign out');
    await press(page, 'Forgot password');
    await choosePassword(NEW_PASSWORD);
    await expect(page.locator('main#view')).toBeVisible();
  });

  await test.step('deletes the account, and cannot come back', async () => {
    await openScreen(page, 'you-account');
    await press(page, 'Delete account');
    const sheet = page.getByRole('dialog');
    expect(await findFaults(page, 'delete account')).toEqual([]);
    await sheet.getByLabel('Type "delete"').fill('delete');
    await sheet.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(NEW_PASSWORD);
    await press(page, 'Sign in');
    await expect(page.getByRole('alert')).toHaveText('Wrong email or password.');
  });

  await page.context().close();
});
