import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { runAsUser } from '../../../server/current-user.ts';
import { jobs } from '../../../server/database/schema/index.ts';
import { startDresser, type TestDresser } from '../../fixtures/dresser.ts';

let dir: string;
let dresser: TestDresser;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'dresser-jobs-'));
  dresser = await startDresser({ dir, onDisk: true });
});

afterEach(async () => {
  await dresser.close();
  rmSync(dir, { recursive: true, force: true });
});

const getJob = () => dresser.server.store.db.select().from(jobs).where(eq(jobs.id, 'paid')).get()!;

function leaveRunning(tries: number) {
  const { server } = dresser;
  runAsUser('owner', () => server.jobs.add('ask', { id: 'd1' }, { key: 'paid' }));
  server.store.db.update(jobs).set({ state: 'running', tries }).where(eq(jobs.id, 'paid')).run();
}

it('gives up a job that was cut off by a crash as often as it may be tried', () => {
  const run = vi.fn(async () => {});
  const dead = vi.fn();
  dresser.server.jobs.on('ask', run, { tries: 3, dead });
  leaveRunning(3);

  dresser.server.jobs.start();

  expect(getJob().state).toBe('failed');
  expect(dead).toHaveBeenCalledWith({ id: 'd1' }, expect.stringContaining('Try again'));
  expect(run).not.toHaveBeenCalled();
});

it('goes on with a job that was cut off once', async () => {
  const run = vi.fn(async () => {});
  dresser.server.jobs.on('ask', run, { tries: 3 });
  leaveRunning(1);

  dresser.server.jobs.start();
  await dresser.jobsDone();

  expect(run).toHaveBeenCalledOnce();
  expect(getJob().state).toBe('done');
});

it('does not count a try that ends with an ordinary stop of the server', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  dresser.server.jobs.on('ask', () => new Promise(() => {}), { tries: 1 });
  dresser.server.jobs.start();
  runAsUser('owner', () => dresser.server.jobs.add('ask', {}, { key: 'paid' }));
  await vi.advanceTimersByTimeAsync(10);
  expect(getJob()).toMatchObject({ state: 'running', tries: 1 });

  const stopped = dresser.server.jobs.stop();
  await vi.advanceTimersByTimeAsync(9000);
  await stopped;
  vi.useRealTimers();

  expect(getJob()).toMatchObject({ state: 'queued', tries: 0 });
});
