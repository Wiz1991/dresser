import { AsyncLocalStorage } from 'node:async_hooks';
import { AppError } from '../../domain/app-error.ts';
import { cleanMessage } from '../../server/analytics/private-details.ts';
import { pack, packInParts, unpack } from '../bindings/wire.ts';
import type { Work } from './work.ts';

export const HANDS = 8;

export type Hand = (task: ReadableStream) => Promise<Response>;

interface Failed {
  message: string;
  status?: number;
  code?: string;
}

const insideHand = new AsyncLocalStorage<true>();
const busy = new Set<number>();
const waiting: ((place: number) => void)[] = [];
let getHand: ((place: number) => Hand) | undefined;

export const setHands = (way: typeof getHand) => {
  getHand = way;
};

export async function askHand(work: Work, args: unknown[]): Promise<any> {
  if (!getHand || insideHand.getStore()) {
    return perform(work, args);
  }

  const task = packInParts({ work, args });
  const { value, failed } = await send(task);

  if (failed) {
    throw toError(failed);
  }

  return value;
}

export async function takeTask(task: Buffer): Promise<Buffer> {
  const { work, args } = unpack(task);

  try {
    return pack({ value: await insideHand.run(true, () => perform(work, args)) });
  } catch (error) {
    const { message, status, code } = error as Failed;
    return pack({ failed: { message: message ?? String(error), status, code } satisfies Failed });
  }
}

async function perform(work: Work, args: unknown[]) {
  const { WORK } = await import('./work.ts');
  return (WORK[work] as (...args: any[]) => unknown)(...args);
}

async function send(task: Buffer[]): Promise<{ value?: unknown; failed?: Failed }> {
  const place = await takePlace();

  try {
    return await sendTo(place, task).catch(error => {
      console.warn({ message: 'picture work is tried again', err: cleanMessage(String(error)) });
      return sendTo(place, task);
    });
  } finally {
    leavePlace(place);
  }
}

async function sendTo(place: number, task: Buffer[]) {
  const answer = await getHand!(place)(toStream(task));

  if (!answer.ok) {
    throw new Error(`Picture work stopped with ${answer.status}`);
  }

  return unpack(Buffer.from(await answer.arrayBuffer()));
}

function toStream(parts: Buffer[]) {
  const left = [...parts];

  return new ReadableStream({
    pull(controller) {
      const part = left.shift();

      if (part) {
        controller.enqueue(new Uint8Array(part.buffer, part.byteOffset, part.length));
      } else {
        controller.close();
      }
    },
  });
}

function takePlace(): Promise<number> {
  for (let place = 0; place < HANDS; place++) {
    if (!busy.has(place)) {
      busy.add(place);
      return Promise.resolve(place);
    }
  }

  return new Promise(resolve => waiting.push(resolve));
}

function leavePlace(place: number) {
  const next = waiting.shift();

  if (next) {
    next(place);
  } else {
    busy.delete(place);
  }
}

const toError = ({ message, status, code }: Failed) =>
  status && code ? new AppError(status, code, message) : new Error(message);
