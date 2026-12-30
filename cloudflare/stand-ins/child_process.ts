import { EventEmitter } from 'node:events';
import { askHome } from '../ask-home.ts';
import { askHand } from '../hands/ask-hand.ts';

type Helper = (question: any) => Promise<unknown>;

const HELPERS: Record<string, Helper> = {
  cutout: question => askHand('cutout', [question]),
  voice: question => askHome('voice', question),
  reader: question => askHand('reader', [question]),
};

function getHelper(file: string) {
  if (file.includes('cutout')) {
    return HELPERS.cutout;
  }

  return file.includes('voice') ? HELPERS.voice : HELPERS.reader;
}

export type ChildProcess = any;

export function fork(file: string) {
  const help = getHelper(String(file));

  const child: any = Object.assign(new EventEmitter(), {
    channel: { ref() {}, unref() {} },
    ref() {},
    unref() {},
    kill() {},
    send(question: unknown, sent?: (error: Error | null) => void) {
      help(question).then(
        reply => {
          sent?.(null);
          child.emit('message', reply);
        },
        error => child.emit('error', error),
      );
    },
  });

  return child;
}
