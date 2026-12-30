import { EventEmitter } from 'node:events';
import { askHome } from '../ask-home.ts';

const getHelper = (file: string) => {
  if (file.includes('cutout')) {
    return 'cutout';
  }

  return file.includes('voice') ? 'voice' : 'reader';
};

export type ChildProcess = any;

export function fork(file: string) {
  const helper = getHelper(String(file));

  const child: any = Object.assign(new EventEmitter(), {
    channel: { ref() {}, unref() {} },
    ref() {},
    unref() {},
    kill() {},
    send(question: unknown, sent?: (error: Error | null) => void) {
      askHome(helper, question).then(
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
