import { checkHealth } from '@komoda/server/worker/check-health.ts';
import { afterEach, beforeEach, expect, it, type Mock, vi } from 'vitest';

let up: Mock;
let down: Mock;

beforeEach(() => {
  up = vi.spyOn(console, 'log').mockImplementation(() => {}) as Mock;
  down = vi.spyOn(console, 'error').mockImplementation(() => {}) as Mock;
});

afterEach(() => vi.restoreAllMocks());

it('says that Komoda is up', async () => {
  await checkHealth(async () => Response.json({ ok: true }));
  expect(up).toHaveBeenCalledWith(expect.objectContaining({ komoda: 'up' }));
  expect(down).not.toHaveBeenCalled();
});

it('says that Komoda is down when it answers with an error', async () => {
  await checkHealth(async () => new Response('', { status: 503 }));
  expect(up).not.toHaveBeenCalled();

  expect(down).toHaveBeenCalledWith(
    expect.objectContaining({ komoda: 'down', err: 'Error: Komoda answered with 503' }),
  );
});

it('says that Komoda is down when it does not start', async () => {
  await checkHealth(async () => {
    throw new Error('no such table');
  });

  expect(down).toHaveBeenCalledOnce();
});
