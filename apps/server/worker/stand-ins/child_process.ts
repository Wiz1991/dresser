import { EventEmitter } from 'node:events';
import { processImage } from '../bindings/image-processors.ts';

type Helper = (question: any) => Promise<unknown>;

const HELPERS: Record<string, Helper> = {
  cutout: question => processImage('cutout', [question]),
  reader: question => processImage('reader', [question]),
};

function getHelper(file: string) {
  return file.includes('cutout') ? HELPERS.cutout : HELPERS.reader;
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
