import { afterEach, beforeEach, expect, it, type Mock, vi } from 'vitest';
import { watch } from '../../../cloudflare/watch/watch.ts';

const ADDRESS = 'https://komoda.example/healthz';

let fetched: Mock;
let up: Mock;
let down: Mock;

beforeEach(() => {
  fetched = vi.fn();
  vi.stubGlobal('fetch', fetched);
  up = vi.spyOn(console, 'log').mockImplementation(() => {}) as Mock;
  down = vi.spyOn(console, 'error').mockImplementation(() => {}) as Mock;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const well = () => Response.json({ ok: true });

it('says that Komoda is up', async () => {
  fetched.mockImplementation(async () => well());
  await watch(ADDRESS, 0);
  expect(up).toHaveBeenCalledWith(expect.objectContaining({ komoda: 'up' }));
  expect(down).not.toHaveBeenCalled();
});

it('tries again before it says that Komoda is down', async () => {
  fetched.mockRejectedValueOnce(new Error('cut off')).mockImplementation(async () => well());
  await watch(ADDRESS, 0);
  expect(up).toHaveBeenCalledOnce();
});

it('says that Komoda is down', async () => {
  fetched.mockImplementation(async () => new Response('', { status: 503 }));
  await watch(ADDRESS, 0);
  expect(up).not.toHaveBeenCalled();

  expect(down).toHaveBeenCalledWith(
    expect.objectContaining({ komoda: 'down', err: 'Error: Komoda answered with 503' }),
  );
});

it('does not take a page of another service for Komoda', async () => {
  fetched.mockImplementation(async () => new Response('<h1>Checking your browser</h1>'));
  await watch(ADDRESS, 0);
  expect(down).toHaveBeenCalledOnce();
});
