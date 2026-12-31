import { EventEmitter } from 'node:events';
import { askVoice, wakeVoice } from '../bindings/ask-voice.ts';
import { processImage } from '../bindings/image-processors.ts';

type Helper = (question: any) => Promise<unknown>;

const HELPERS: Record<string, Helper> = {
  cutout: question => processImage('cutout', [question]),
  voice: askVoice,
  reader: question => processImage('reader', [question]),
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

  if (help === askVoice) {
    wakeVoice();
  }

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
