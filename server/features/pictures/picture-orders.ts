import { AppError } from '../../../domain/app-error.ts';
import type { FlatLay, TryOn } from '../../../domain/types.ts';
import type { Book } from '../../ai/picture-models.ts';
import type { AppContext } from '../../context.ts';
import { Retry } from '../../jobs/jobs.ts';
import { isStorageUnavailable } from '../../storage/storage.ts';

type Kind = 'flatlay' | 'tryon';

export interface PictureOrders {
  book: (key: string) => Book;
  step: (key: string, text: string) => void;
  finish: (key: string, result: Partial<FlatLay & TryOn>) => void;
  guard: <Payload>(
    find: (payload: Payload, tries: number) => string | null,
    run: (key: string, payload: Payload) => Promise<void>,
  ) => (payload: Payload, job: { tries: number }) => Promise<void>;
}

const TRIES_FOR_OUR_FAULTS = 3;

export const getFinalError = (error: string) =>
  error.replace(/\s*Trying again soon\.$/, ' Try again later.');

export function createPictureOrders({ store, log }: AppContext, kind: Kind): PictureOrders {
  const put = (record: FlatLay | TryOn) => store.save(kind as 'flatlay', record as FlatLay);

  const book = (key: string): Book => ({
    calls: () => store.get(kind, key)?.calls ?? [],
    alive: () => store.get(kind, key)?.state === 'working',
    save: call => {
      const record = store.get(kind, key);
      if (!record) {
        return;
      }

      const others = (record.calls ?? []).filter(
        old => old.key !== call.key || (old.state === 'failed' && old.at !== call.at),
      );
      const calls = [...others, call];
      put({ ...record, calls });
    },
  });

  const step = (key: string, text: string) => {
    store.change(() => {
      const record = store.get(kind, key);
      if (record?.state === 'working') {
        put({ ...record, step: text });
      }
    });
  };

  const finish: PictureOrders['finish'] = (key, result) => {
    store.change(() => {
      const record = store.get(kind, key);
      if (record) {
        put({ ...record, step: undefined, ...result } as FlatLay | TryOn);
      }
    });
  };

  const guard: PictureOrders['guard'] = (find, run) => async (payload, job) => {
    const key = find(payload, job.tries);
    if (!key) {
      return;
    }

    try {
      await run(key, payload);
    } catch (error: any) {
      if (error instanceof Retry || isStorageUnavailable(error)) {
        step(key, error.message);
        throw error;
      }

      if (error instanceof AppError) {
        throw Object.assign(error, { final: true });
      }
      if (error?.final) {
        throw error;
      }

      log.error({ kind, err: String(error?.message ?? error) }, 'picture job');

      throw Object.assign(
        new Error('Something went wrong while making the picture. Nothing of yours was changed.'),
        { final: job.tries >= TRIES_FOR_OUR_FAULTS },
      );
    }
  };

  return { book, step, finish, guard };
}
