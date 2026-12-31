import { AsyncResource } from 'node:async_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Question, Readers } from '@komoda/documents/readers.ts';
import { AppError } from '@komoda/domain/app-error.ts';
import { getZoneAt } from '@komoda/domain/time.ts';
import { findCurrentUserId } from '../current-user.ts';
import * as processor from '../image-processor.ts';

interface Turn {
  person: string;
  take: () => Promise<void>;
}

const LIMIT = 20_000;
const LIMIT_FOR_MANUALS = 90_000;

let isBusy = false;
let turn = 0;
const waiting: Turn[] = [];
const lastTurnOf = new Map<string, number>();

export function readDocument<K extends keyof Readers>(
  what: K,
  ...args: Parameters<Readers[K]>
): Promise<Awaited<ReturnType<Readers[K]>>> {
  const zone = getZoneAt(Date.now());

  const answer = new Promise((resolve, reject) => {
    waiting.push({
      person: findCurrentUserId() ?? '',
      take: AsyncResource.bind(() => ask({ what, zone, args }).then(resolve, reject)),
    });
  });

  void takeTurns();
  return answer as Promise<Awaited<ReturnType<Readers[K]>>>;
}

async function takeTurns() {
  if (isBusy) {
    return;
  }

  isBusy = true;

  while (waiting.length) {
    const next = getNextTurn();
    waiting.splice(waiting.indexOf(next), 1);
    lastTurnOf.set(next.person, ++turn);
    await next.take();
  }

  lastTurnOf.clear();
  isBusy = false;
}

function getNextTurn() {
  const lastTurn = ({ person }: Turn) => lastTurnOf.get(person) ?? 0;
  return waiting.reduce((first, other) => (lastTurn(other) < lastTurn(first) ? other : first));
}

async function ask(question: Question): Promise<unknown> {
  const isManual = question.what === 'pages' || question.what === 'cut';
  const ending = new AbortController();

  const tooLate = sleep(isManual ? LIMIT_FOR_MANUALS : LIMIT, undefined, {
    signal: ending.signal,
    ref: false,
  }).then(() => {
    throw createUnreadableError();
  });

  try {
    return await Promise.race([processor.readDocument(question), tooLate]);
  } catch (error) {
    throw error instanceof AppError ? error : createUnreadableError();
  } finally {
    ending.abort();
  }
}

const createUnreadableError = () => new AppError(422, 'unreadable', 'Couldn’t read this.');
