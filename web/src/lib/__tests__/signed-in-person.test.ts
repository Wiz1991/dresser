import { afterEach, beforeEach, expect, test, vi } from 'vitest';

let kept: Record<string, string>;

beforeEach(() => {
  vi.resetModules();
  kept = {};

  const storage = {
    getItem: (name: string) => kept[name] ?? null,
    setItem: (name: string, value: string) => {
      kept[name] = value;
    },
    removeItem: (name: string) => {
      delete kept[name];
    },
  };

  vi.stubGlobal('window', {});
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('sessionStorage', { clear: () => {} });

  vi.stubGlobal(
    'localStorage',
    new Proxy(storage, {
      ownKeys: () => Object.keys(kept),
      getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const openApp = () => import('../signed-in-person.ts');

test('a device that becomes the tablet of the same person keeps nothing private', async () => {
  const { setSignedInPerson, startSignOut } = await openApp();
  kept = { 'dresser.who': 'ann', 'dresser.receipt': 'annsecret', 'dresser.theme': 'dark' };
  startSignOut();

  const isSame = await setSignedInPerson('ann');

  expect(isSame, 'the page starts afresh').toBe(false);
  expect(kept).toEqual({ 'dresser.who': 'ann', 'dresser.theme': 'dark' });
  expect(await setSignedInPerson('ann'), 'once only').toBe(true);
});

test('the same person coming back keeps what they were writing', async () => {
  const { setSignedInPerson } = await openApp();
  kept = { 'dresser.who': 'ann', 'dresser.receipt': 'annsecret' };

  expect(await setSignedInPerson('ann')).toBe(true);
  expect(kept['dresser.receipt']).toBe('annsecret');
});

test('knows a device that somebody else used', async () => {
  const { wasSomebodyElse } = await openApp();
  expect(wasSomebodyElse('ann'), 'a new device').toBe(false);

  kept = { 'dresser.who': 'ben' };
  expect(wasSomebodyElse('ann')).toBe(true);
  expect(wasSomebodyElse('ben')).toBe(false);
});
