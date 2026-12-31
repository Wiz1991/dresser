import type { Page } from '@playwright/test';
import { posed } from '../fakes/drawn.ts';
import { agreeIfAsked, button, choosePlace, exactButton, mainView } from './support/controls.ts';
import { openSignedOutDevice } from './support/devices.ts';
import { findFaults } from './support/faults.ts';
import { stageTab } from './support/outfits.ts';
import { asFile, garment } from './support/pictures.ts';
import { openScreen } from './support/screens.ts';
import { expect, test } from './support/test.ts';
import { WORDS } from './support/words.ts';

const SIGN_IN = WORDS.signIn;
const STEPS = WORDS.firstSteps;
const BODY = WORDS.body;

const NOT_SIGNED_IN = [/^401 /, /console: .*401/];

const stepTitle = (page: Page) => mainView(page).getByRole('heading', { level: 1 });

test.describe('a new server', () => {
  test.use({ begin: 'new' });

  test('says how to get in without Google', async ({ page, problems }) => {
    problems.allow(...NOT_SIGNED_IN);

    await page.goto('/');

    await expect(page.getByText(SIGN_IN.noGoogle)).toBeVisible();
    await expect(page.getByText('node server/sign-in.ts')).toBeVisible();
    await expect(button(page, SIGN_IN.google)).toHaveCount(0);
  });

  test('opens with a link from the server, once, and then asks for the first clothes', async ({
    page,
    dresser,
    browser,
  }, testInfo) => {
    const link = await dresser.signInLink();
    await page.goto(link);
    await expect(mainView(page)).toBeVisible();
    const title = page.getByRole('heading', { level: 1 });

    await test.step('the first outfit can wait', async () => {
      await expect(title).toContainText(STEPS.firstPiece);
      await exactButton(page, STEPS.later).click();
      await expect(page.getByRole('navigation', { name: WORDS.mainMenu })).toBeVisible();
      await expect(page).toHaveURL(/#today$/);
    });

    await test.step('the four questions', async () => {
      await openScreen(page, 'welcome');
      await expect(title).toContainText('Photos');
      await button(page, STEPS.skip).click();

      await expect(title).toContainText(BODY.fit);
      await page.getByLabel(BODY.height).fill('182');
      await button(page, BODY.next).click();

      await expect(title).toContainText('Style');
      await button(page, STEPS.skip).click();

      await expect(title).toContainText('Location');
      await choosePlace(page, 'Lisbon', /portugal/i);

      await expect(page).toHaveURL(/#today/);
      await button(page, STEPS.sampleWardrobe).click();
      await expect(stageTab(page, 'home')).toBeVisible();
    });

    await test.step('the sample is there, and the answers are kept', async () => {
      await dresser.signInAsOwner();

      const { settings } = await dresser.untilState(
        ({ items }) => items.length > 20 && items.every(item => item.sample),
      );

      expect(settings.place?.name).toMatch(/lisbon/i);
      expect(settings.body.height, 'the sample does not replace it').toBe(182);
      await dresser.until(state => state.forecast, 20_000);
    });

    await test.step('the same link does not work a second time', async () => {
      const stranger = await openSignedOutDevice(browser, dresser, testInfo);
      await stranger.goto(link);
      await expect(stranger.getByRole('alert')).toContainText(/no longer works/i);
      await expect(mainView(stranger)).toHaveCount(0);
    });

    await test.step('an address that is not on the list gets none', async () => {
      await expect(dresser.signInLink('eve@example.com')).rejects.toThrow(/not on the list/);
    });
  });

  test.describe('with Google', () => {
    test.use({
      env: {
        GOOGLE_CLIENT_ID: 'test.apps.googleusercontent.com',
        GOOGLE_CLIENT_SECRET: 'test-secret',
      },
    });

    async function standInForGoogle(page: Page) {
      let askedUrl = '';

      await page.route('https://accounts.google.com/**', route => {
        askedUrl = route.request().url();
        return route.fulfill({ contentType: 'text/html', body: '<h1>Google</h1>' });
      });

      return () => new URL(askedUrl).searchParams;
    }

    test('one button leads to Google, which is asked only who this is', async ({
      page,
      dresser,
      problems,
    }) => {
      problems.allow(...NOT_SIGNED_IN);
      const askedOfGoogle = await standInForGoogle(page);

      await page.goto('/');
      await button(page, SIGN_IN.google).click();

      await expect(page.getByRole('heading', { name: 'Google' })).toBeVisible();
      const question = askedOfGoogle();
      expect(question.get('scope')!.split(' ').sort()).toEqual(['email', 'openid', 'profile']);
      expect(question.get('redirect_uri')).toBe(`${dresser.url}/api/auth/callback/google`);
      expect(question.get('client_id')).toBe('test.apps.googleusercontent.com');
    });

    test('somebody Google sends back who is not on the list is told so', async ({
      page,
      dresser,
      problems,
    }) => {
      problems.allow(...NOT_SIGNED_IN);

      await page.goto('/?error=not_allowed');

      await expect(page.getByRole('alert')).toContainText(/isn’t on the list/i);
      await expect(page).toHaveURL(`${dresser.url}/`);
    });

    test('Connect Gmail is one press', async ({ page, dresser }) => {
      await dresser.signInAsOwner();
      await dresser.call('PATCH', '/api/settings', { onboarded: true });
      await page.goto(await dresser.signInLink());
      await expect(mainView(page)).toBeVisible();
      const askedOfGoogle = await standInForGoogle(page);

      await openScreen(page, 'you-connections');
      await button(page, WORDS.settings.connectGmail).click();

      const google = page.getByRole('heading', { name: 'Google', exact: true });
      await expect(google, 'not the row for Google Calendar').toBeVisible();
      expect(askedOfGoogle().get('scope')).toContain('gmail.readonly');
      expect(askedOfGoogle().get('access_type')).toBe('offline');
    });
  });
});

test.describe('a server without Google', () => {
  const NAME = 'Name';
  const PASSWORD = 'Password';

  test.describe('with passwords', () => {
    test.use({ begin: 'new', env: { OWNER_EMAIL: '', SIGN_IN: 'password' } });

    test('the first person makes an account, and signs in with it again', async ({
      page,
      problems,
    }) => {
      problems.allow(...NOT_SIGNED_IN, /\b40[13]\b/);
      await page.goto('/');
      await page.getByLabel(NAME, { exact: true }).fill('Ann');
      await page.getByLabel(PASSWORD).fill('long enough');
      expect(await findFaults(page, 'create account')).toEqual([]);
      await button(page, 'Create account').click();
      await expect(mainView(page)).toContainText(STEPS.firstPiece);

      await openScreen(page, 'you-account');
      await expect(page.getByRole('heading', { name: 'People' })).toBeVisible();
      expect(await findFaults(page, 'account')).toEqual([]);
      await button(page, WORDS.settings.signOut).click();

      await expect(exactButton(page, 'Sign in')).toBeVisible();
      await page.getByLabel(NAME, { exact: true }).fill('ann');
      await page.getByLabel(PASSWORD).fill('something else');
      await exactButton(page, 'Sign in').click();
      await expect(page.getByRole('alert')).toContainText('rong');
      await page.getByLabel(PASSWORD).fill('long enough');
      await exactButton(page, 'Sign in').click();
      await expect(mainView(page)).toBeVisible();
    });

    test('somebody who was added deletes their account', async ({ page, problems }) => {
      problems.allow(...NOT_SIGNED_IN, /\b40[13]\b/);
      const { deleteAccount } = WORDS.settings;
      const ben = { name: 'Ben', password: 'bens password' };

      const signIn = async () => {
        await expect(exactButton(page, 'Sign in')).toBeVisible();
        await page.getByLabel(NAME, { exact: true }).fill(ben.name);
        await page.getByLabel(PASSWORD).fill(ben.password);
        await exactButton(page, 'Sign in').click();
      };

      await test.step('the owner adds him', async () => {
        await page.goto('/');
        await page.getByLabel(NAME, { exact: true }).fill('Ann');
        await page.getByLabel(PASSWORD).fill('long enough');
        await button(page, 'Create account').click();
        await expect(mainView(page)).toContainText(STEPS.firstPiece);

        await page.evaluate(async person => {
          const headers = { 'content-type': 'application/json', 'x-dresser': '1' };
          const body = JSON.stringify(person);
          await fetch('/api/people', { method: 'POST', headers, body });
        }, ben);

        await openScreen(page, 'you-account');
        await expect(exactButton(page, deleteAccount), 'not the owner').toHaveCount(0);
        await button(page, WORDS.settings.signOut).click();
      });

      await test.step('he deletes his account with his password', async () => {
        await signIn();
        await expect(mainView(page)).toContainText(STEPS.firstPiece);
        await openScreen(page, 'you-account');
        await exactButton(page, deleteAccount).click();
        const sheet = page.getByRole('dialog');
        await sheet.getByLabel(PASSWORD).fill('a wrong one');
        await exactButton(sheet, 'Delete').click();
        await expect(sheet.getByRole('alert')).toContainText('rong');
        await sheet.getByLabel(PASSWORD).fill(ben.password);
        expect(await findFaults(page, 'delete account')).toEqual([]);
        await exactButton(sheet, 'Delete').click();
      });

      await test.step('and cannot come back', async () => {
        await signIn();
        await expect(page.getByRole('alert')).toContainText('rong');
      });
    });
  });

  test.describe('and no sign-in', () => {
    test.use({ begin: 'new', env: { OWNER_EMAIL: '', SIGN_IN: 'none' } });

    test('one person goes straight in, and two choose', async ({ page, problems }) => {
      problems.allow(...NOT_SIGNED_IN);
      await page.goto('/');
      await expect(mainView(page)).toContainText(STEPS.firstPiece);

      await openScreen(page, 'you-account');
      await exactButton(page, 'Add person').click();
      const sheet = page.getByRole('dialog');
      await sheet.getByLabel(NAME, { exact: true }).fill('Ben');
      await exactButton(sheet, 'Add').click();
      await expect(exactButton(page, 'Remove Ben')).toBeVisible();
      await button(page, 'Switch person').click();

      await expect(exactButton(page, 'Me')).toBeVisible();
      expect(await findFaults(page, 'who are you')).toEqual([]);
      await exactButton(page, 'Ben').click();
      await expect(mainView(page)).toContainText(STEPS.firstPiece);
    });
  });
});

test('signing out ends the session on the server', async ({ page, dresser, problems }) => {
  problems.allow(/\b401\b/);
  await openScreen(page, 'today');
  await openScreen(page, 'you-account');

  await button(page, WORDS.settings.signOut).click();
  await agreeIfAsked(page, /sign out/i);

  await expect(page.getByText(SIGN_IN.noGoogle)).toBeVisible();
  await page.goBack().catch(() => null);
  await expect(mainView(page)).toHaveCount(0);
  await expect(dresser.state()).rejects.toMatchObject({ status: 401 });
});

test.describe('someone starting from nothing', () => {
  test.use({ begin: 'empty' });

  test('every step can be skipped, and every screen offers what to do next', async ({
    page,
    dresser,
  }) => {
    await test.step('skip the first outfit and the four questions', async () => {
      const faults: string[] = [];
      await openScreen(page, 'today');
      faults.push(...(await findFaults(page, 'first outfit')));
      await exactButton(page, STEPS.later).click();
      await expect(page.getByRole('navigation', { name: WORDS.mainMenu })).toBeVisible();
      await dresser.until(state => state.settings.onboarded);
      await openScreen(page, 'welcome');

      for (let step = 1; step <= 4; step++) {
        await expect(mainView(page)).toContainText(`${step} of 4`);
        faults.push(...(await findFaults(page, `step ${step}`)));
        await button(page, STEPS.skip).click();
      }

      expect(faults).toEqual([]);
    });

    const SCREENS = [
      'today',
      'wardrobe',
      'laundry',
      'plan',
      'wardrobe-wanted',
      'you',
      'add',
      'you-settings',
    ];

    for (const screen of SCREENS) {
      await test.step(`${screen} offers something to do`, async () => {
        await openScreen(page, screen);
        const view = mainView(page);
        const textLength = async () => (await view.innerText()).trim().length;
        await expect.poll(textLength, screen).toBeGreaterThan(8);

        const somethingToDo = view
          .getByRole('button')
          .or(view.getByRole('link'))
          .filter({ visible: true })
          .first();

        await expect(somethingToDo, `${screen} offers something to do`).toBeVisible();
      });
    }
  });

  test('photos in any order make the first outfit, and the questions can come after it', async ({
    page,
    dresser,
  }) => {
    test.setTimeout(180_000);
    const title = stepTitle(page);
    const photos = page.getByRole('region', { name: 'First outfit' }).locator('input[type=file]');

    const addPiece = async (name: string, colour: string, kind: string) => {
      await photos.last().setInputFiles(await asFile(name, garment(colour)));
      const kinds = page.getByRole('combobox', { name: STEPS.whatIsThis });
      await expect(kinds, 'the photo is read').toBeVisible({ timeout: 60_000 });
      await kinds.click();
      await page.getByRole('option', { name: kind, exact: true }).click();
      await expect(kinds).toHaveCount(0);
    };

    await test.step('any item can come first', async () => {
      await openScreen(page, 'today');
      await expect(title).toContainText(STEPS.firstPiece);
      await addPiece('skirt', '#7a2f2f', 'Skirt');
      await expect(title).toHaveText('Add something to wear with this skirt');
      expect(await findFaults(page, 'one item')).toEqual([]);
      await addPiece('top', '#2f4a7a', 'T-shirt');
    });

    await test.step('and the outfit is there', async () => {
      await expect(title).toHaveText('Your first outfit');
      await expect(exactButton(page, WORDS.wearThis)).toBeVisible();
      expect(await findFaults(page, 'the first outfit')).toEqual([]);
    });

    await test.step('the questions are there, and one can go back', async () => {
      await exactButton(page, 'Your fit and style').click();
      await expect(mainView(page)).toContainText('1 of 4');

      expect((await dresser.state()).items.map(item => item.type).sort()).toEqual(['skirt', 'tee']);

      await button(page, BODY.back).click();
    });

    await test.step('it is worn', async () => {
      await exactButton(page, WORDS.wearThis).click();
      await expect(page).toHaveURL(/#today$/);
      const wearing = await dresser.until(state => state.wearing);
      expect(wearing.ids).toHaveLength(2);
      expect((await dresser.state()).settings.onboarded).toBe(true);
    });
  });

  test('a dress is an outfit, and a wrong type is changed in the list', async ({
    page,
    dresser,
  }) => {
    test.setTimeout(120_000);
    const title = stepTitle(page);
    const first = page.getByRole('region', { name: 'First outfit' });
    const choose = (type: string) => page.getByRole('option', { name: type, exact: true }).click();

    await test.step('taken for a skirt', async () => {
      await openScreen(page, 'today');
      const photos = first.locator('input[type=file]');
      await photos.last().setInputFiles(await asFile('dress', garment('#2f6a4a')));
      const question = page.getByRole('combobox', { name: STEPS.whatIsThis });
      await expect(question).toBeVisible({ timeout: 60_000 });
      await question.click();
      await choose('Skirt');
      await expect(title).toHaveText('Add something to wear with this skirt');
    });

    await test.step('and changed to a dress', async () => {
      await first.getByRole('combobox', { name: /^Type of/ }).click();
      await choose('Dress');
      await expect(title).toHaveText('Your first outfit');
    });

    await test.step('it is worn without shoes', async () => {
      await exactButton(page, WORDS.wearThis).click();
      await expect(page).toHaveURL(/#today$/);
      const wearing = await dresser.until(state => state.wearing);
      expect(wearing.ids).toHaveLength(1);
      expect((await dresser.state()).items.map(item => item.type)).toEqual(['dress']);
    });
  });

  test('a photo is taken with the camera of the phone, agreed to once and kept, and nothing typed is lost', async ({
    page,
    dresser,
    problems,
  }) => {
    problems.allow(/\b422\b/);
    const title = stepTitle(page);
    const sheet = page.getByRole('dialog');
    const height = page.getByLabel(BODY.height);
    const shoes = page.getByLabel(BODY.shoes, { exact: true });
    const isTouch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);

    const giveFrontPhoto = async (photo: Awaited<ReturnType<typeof asFile>>) => {
      const chooser = page.waitForEvent('filechooser');
      await exactButton(page, BODY.front).click();

      if (isTouch) {
        await page.getByRole('menuitem', { name: BODY.takePhoto }).click();
      }

      await (await chooser).setFiles(photo);
    };

    const confirm = () =>
      exactButton(sheet.filter({ hasText: 'I am an adult' }), WORDS.confirm).click();

    await test.step('the front camera of the phone is asked for', async () => {
      await dresser.call('PATCH', '/api/settings', { onboarded: true });
      await openScreen(page, 'welcome');
      await expect(page.getByLabel(BODY.takeFront)).toHaveAttribute('capture', 'user');
      await expect(page.getByLabel(BODY.addFront)).not.toHaveAttribute('capture');
    });

    await test.step('one with nobody on it is refused, after the yes', async () => {
      await giveFrontPhoto(await asFile('empty', posed(null)));
      expect((await dresser.state()).bodyPhotos, 'not before the yes').toHaveLength(0);
      await confirm();
      await expect(sheet).toContainText(BODY.nobodyFound);
      await button(sheet, BODY.chooseAnother).click();
      expect((await dresser.state()).bodyPhotos).toHaveLength(0);
    });

    await test.step('a good one is kept, without asking again', async () => {
      await giveFrontPhoto(await asFile('me', posed('front')));
      await expect(mainView(page).locator('img')).toHaveCount(1);
      const { settings, bodyPhotos } = await dresser.state();
      expect(settings.adultConfirmed).toBe(true);
      expect(bodyPhotos.map(photo => photo.kind)).toEqual(['front']);

      await button(page, BODY.next).click();
      await expect(title).toContainText(BODY.fit);
    });

    await test.step('what is typed outlives a reload and going back', async () => {
      await height.fill('168');
      await page.getByLabel(BODY.born).fill('1991');
      await shoes.fill('39');

      await page.reload();
      await expect(title).toContainText(BODY.fit);
      await expect(height).toHaveValue('168');

      await button(page, BODY.back).click();
      await expect(mainView(page).locator('img')).toHaveCount(1);
      await button(page, BODY.next).click();
      await expect(shoes).toHaveValue('39');
    });

    await test.step('every answer is kept', async () => {
      await button(page, BODY.next).click();
      await expect(title).toContainText('Style');
      await page.getByLabel('What you like to wear').fill('Heavy cotton');
      await button(page, BODY.next).click();
      await dresser.until(state => state.settings.look.note === 'Heavy cotton');
      await expect(title).toContainText('Location');

      const { body, look, sizes } = (await dresser.state()).settings;
      expect([body.height, look.born, sizes.shoes]).toEqual([168, 1991, '39']);
    });

    await test.step('the last one is skipped', async () => {
      await button(page, STEPS.skip).click();
      await expect(page.getByRole('navigation', { name: WORDS.mainMenu })).toBeVisible();
      expect((await dresser.state()).settings.onboarded).toBe(true);
    });

    await test.step('the steps can be opened again, and closed', async () => {
      const unfinishedSteps = () => page.evaluate(() => sessionStorage.getItem('dresser.welcome'));
      await expect.poll(unfinishedSteps, 'the last step is through').toBeNull();

      await openScreen(page, 'welcome');
      await expect(mainView(page)).toContainText('1 of 4');
      await page.getByRole('link', { name: WORDS.close }).click();
      await expect(page).toHaveURL(/#you-settings$/);
    });
  });
});
