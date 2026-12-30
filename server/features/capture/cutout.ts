import { type ChildProcess, fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pLimit from 'p-limit';
import type { Ask, Reply } from './cutout/helper-process.ts';
import type { Cutout } from './cutout/render.ts';

const HELPER = fileURLToPath(new URL('./cutout/helper-process.ts', import.meta.url));
const IDLE = 5 * 60_000;
const LIMIT = 90_000;
const MOST_TRIES = 3;
export const CUTOUTS_AT_ONCE = Number(process.env.DRESSER_PHOTOS_AT_ONCE) || 2;

interface Waiting {
  asked: ChildProcess;
  resolve: (answer: Cutout) => void;
  reject: (error: Error) => void;
}

const markCrashed = (error: Error) => Object.assign(error, { crashed: true });
const isCrash = (error: unknown) => !!(error as { crashed?: boolean } | null)?.crashed;

let helper: ChildProcess | undefined;
let plainHelper: ChildProcess | undefined;
let idle: NodeJS.Timeout | undefined;
let lastId = 0;
let crashes = 0;
const waiting = new Map<number, Waiting>();
const limit = pLimit({ concurrency: CUTOUTS_AT_ONCE, rejectOnClear: true });

type Options = Pick<Ask, 'isQuick'>;

export async function createCutout(photo: Buffer, options: Options = {}): Promise<Cutout> {
  const made = await limit(() => send(photo, options));
  return { ...made, image: Buffer.from(made.image) };
}

export function stopCutout() {
  clearTimeout(idle);
  limit.clearQueue();
  const stopped = helper;
  helper = undefined;
  stopped?.kill('SIGKILL');
  rejectAll([...waiting], new Error('Stopped.'));
}

async function send(photo: Buffer, options: Options): Promise<Cutout> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await askHelper(photo, options);
    } catch (error) {
      if (!isCrash(error) || attempt === MOST_TRIES) {
        throw error;
      }

      if (attempt === MOST_TRIES - 1 && (!helper || helper !== plainHelper)) {
        helper?.kill('SIGKILL');
        helper = startHelper({ plain: true });
      }
    }
  }
}

async function askHelper(photo: Buffer, options: Options): Promise<Cutout> {
  clearTimeout(idle);
  helper ??= startHelper({ plain: crashes > 1 });
  const current = helper;
  current.ref();
  current.channel?.ref();
  const id = ++lastId;
  let tooLate: NodeJS.Timeout | undefined;

  try {
    return await new Promise<Cutout>((resolve, reject) => {
      waiting.set(id, { asked: current, resolve, reject });

      tooLate = setTimeout(() => {
        if (waiting.has(id)) {
          current.kill('SIGKILL');
        }
      }, LIMIT);

      current.send({ id, photo, ...options } satisfies Ask, error => {
        if (error) {
          waiting.delete(id);
          reject(markCrashed(error));
        }
      });
    });
  } finally {
    clearTimeout(tooLate);
  }
}

function startHelper({ plain }: { plain: boolean }): ChildProcess {
  const started = fork(HELPER, [], {
    env: buildHelperEnvironment(plain),
    execArgv: [],
    serialization: 'advanced',
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
  });

  if (plain) {
    plainHelper = started;
  }

  started.on('message', takeReply);
  started.on('error', () => started.kill());

  started.on('exit', () => {
    if (helper === started) {
      helper = undefined;
    }

    onCrash(started);
  });

  return started;
}

function buildHelperEnvironment(plain: boolean) {
  const env: Record<string, string> = {};

  for (const name of ['PATH', 'HOME', 'TMPDIR', 'MODELS_DIR', 'DATA_DIR', 'LD_LIBRARY_PATH']) {
    const value = process.env[name];
    if (value) {
      env[name] = value;
    }
  }

  return {
    ...env,
    ...(plain && { DRESSER_CUTOUT: 'plain' }),
    ORT_DISABLE_TELEMETRY: '1',
    MALLOC_ARENA_MAX: '2',
    MALLOC_MMAP_THRESHOLD_: '1048576',
    MALLOC_TRIM_THRESHOLD_: '1048576',
  };
}

function takeReply({ id, ok, error }: Reply) {
  const asker = waiting.get(id);
  waiting.delete(id);

  if (error) {
    asker?.reject(new Error(error));
  } else {
    asker?.resolve(ok!);
  }

  waitForRest();
}

function onCrash(crashed: ChildProcess) {
  const askers = [...waiting].filter(([, { asked }]) => asked === crashed);
  if (!askers.length) {
    return;
  }

  crashes++;

  rejectAll(
    askers,
    markCrashed(new Error('Couldn’t process the picture. The server probably ran out of memory.')),
  );
}

function rejectAll(askers: [number, Waiting][], error: Error) {
  for (const [id, { reject }] of askers) {
    waiting.delete(id);
    reject(error);
  }
}

function waitForRest() {
  clearTimeout(idle);

  if (waiting.size) {
    return;
  }

  helper?.unref();
  helper?.channel?.unref();
  idle = setTimeout(stopCutout, IDLE).unref();
}
