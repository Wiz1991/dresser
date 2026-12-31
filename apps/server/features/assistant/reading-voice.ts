import { type ChildProcess, fork } from 'node:child_process';
import { join } from 'node:path';
import type { Ask, Reply } from './reading-voice/helper-process.ts';
import { hasReadingVoice } from './reading-voice/model.ts';

const HELPER = join(import.meta.dirname, 'reading-voice', 'helper-process.ts');
const IDLE = 5 * 60_000;
const LIMIT = 30_000;

let helper: ChildProcess | undefined;
let idle: NodeJS.Timeout | undefined;
let line: Promise<unknown> = Promise.resolve();

export function startReadingVoice() {
  if (hasReadingVoice()) {
    start();
  }
}

export function readOut(ask: Ask, isWanted: () => boolean): Promise<Uint8Array | null> {
  const sound = line.then(() => (isWanted() ? send(ask) : null));
  line = sound.catch(() => {});
  return sound;
}

function start() {
  clearTimeout(idle);
  idle = setTimeout(stopReadingVoice, IDLE).unref();
  helper ??= startHelper();
  return helper;
}

export function stopReadingVoice() {
  clearTimeout(idle);
  helper?.kill('SIGKILL');
  helper = undefined;
}

function send(ask: Ask): Promise<Uint8Array> {
  const asked = start();

  return new Promise((resolve, reject) => {
    const giveUp = () => {
      end();
      stopReadingVoice();
      reject(new Error('The voice stopped'));
    };

    const take = ({ sound, error }: Reply) => {
      end();

      if (sound) {
        resolve(sound);
      } else {
        stopReadingVoice();
        reject(new Error(error));
      }
    };

    const tooLate = setTimeout(giveUp, LIMIT);

    const end = () => {
      clearTimeout(tooLate);
      asked.off('message', take).off('exit', giveUp);
    };

    asked.on('message', take).on('exit', giveUp);
    asked.send(ask, error => error && giveUp());
  });
}

function startHelper() {
  const { PATH, HOME, TMPDIR, MODELS_DIR, DATA_DIR } = process.env;

  const started = fork(HELPER, [], {
    env: { PATH, HOME, TMPDIR, MODELS_DIR, DATA_DIR, ORT_DISABLE_TELEMETRY: '1' },
    execArgv: [],
    serialization: 'advanced',
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
  });

  const forget = () => {
    if (helper === started) {
      helper = undefined;
    }
  };

  started.on('error', forget).on('exit', forget);
  started.unref();
  started.channel?.unref();
  return started;
}

process.on('exit', () => helper?.kill('SIGKILL'));
