import pino from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { consoleLog } from '../../../cloudflare/app/console-log.ts';
import { LOG } from '../../../server/log.ts';

const PRIVATE = /ann@example|red dress|secret-code/;

function startLog() {
  const lines: string[] = [];
  const log = pino(LOG, { write: line => lines.push(line) });
  return { log, read: () => JSON.parse(lines.at(-1)!), lines };
}

function failQuery() {
  const cause = new Error('UNIQUE constraint failed: users.email, ann@example.com');
  return new Error('Failed query: insert into items values (?)\nparams: red dress', { cause });
}

afterEach(() => vi.restoreAllMocks());

describe('the log', () => {
  it('keeps the values of a failed query and email addresses out', () => {
    const { log, read, lines } = startLog();
    log.error(failQuery());
    log.error({ err: failQuery() });
    log.error({ err: failQuery(), route: 'POST /api/items' }, 'red ann@example.com');
    log.warn({ err: 'no answer for ann@example.com' }, 'mail');
    log.warn('ann@example.com is not on the list');

    expect(lines).toHaveLength(5);
    expect(lines.join('')).not.toMatch(PRIVATE);
    expect(read().msg).toBe('…@… is not on the list');
  });

  it('still says what went wrong and where', () => {
    const { log, read } = startLog();
    log.error(failQuery());

    expect(read()).toMatchObject({
      msg: 'Failed query: insert into items values (?)\nparams: …',
      err: {
        type: 'Error',
        stack: expect.stringContaining('failQuery'),
        cause: { message: 'UNIQUE constraint failed: users.email, …@…' },
      },
    });
  });

  it('names a request without its query and its sender', () => {
    const { log, read } = startLog();
    const headers = { cookie: 'secret-code' };
    log.info({ req: { method: 'GET', url: '/api/auth/verify?token=secret-code', headers } }, 'in');
    expect(read().req).toEqual({ method: 'GET', url: '/api/auth/verify' });
  });

  it('gives Cloudflare errors as errors and warnings as warnings', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const plain = vi.spyOn(console, 'log').mockImplementation(() => {});
    const log = pino(LOG, consoleLog);
    log.error({ job: 'tile' }, 'job failed');
    log.warn('slow');
    log.info({ model: 'haiku' }, 'ai');

    expect(error).toHaveBeenCalledWith({ message: 'job failed', job: 'tile' });
    expect(warn).toHaveBeenCalledWith({ message: 'slow' });
    expect(plain).toHaveBeenCalledWith({ message: 'ai', model: 'haiku' });
  });
});
