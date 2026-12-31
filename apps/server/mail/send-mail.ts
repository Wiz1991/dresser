import { AppError } from '@komoda/domain/app-error.ts';
import type { AppContext } from '../context.ts';
import { OWNER, runAsUser } from '../current-user.ts';
import type { Store } from '../database/store/store.ts';
import { deliver, type Mail } from './deliver.ts';
import { getMailSettings } from './mail-settings.ts';

const SENT_TODAY = 'mail:sent';

interface SentToday {
  day: string;
  count: number;
}

export async function sendMail({ store, log }: Pick<AppContext, 'store' | 'log'>, mail: Mail) {
  const { from, dailyLimit } = getMailSettings();
  countMail(store, dailyLimit);

  try {
    await deliver(mail, { address: from, name: 'Komoda' });
  } catch (error) {
    log.warn({ reason: (error as Error).message }, 'mail was not accepted');

    throw new AppError(
      502,
      'mail_failed',
      'The email couldn’t be sent. Check the address or try again later.',
    );
  }
}

function countMail(store: Store, dailyLimit: number) {
  const day = new Date().toISOString().slice(0, 10);

  runAsUser(OWNER, () => {
    const sent = store.getValue<SentToday>(SENT_TODAY);
    const count = sent?.day === day ? sent.count : 0;

    if (count >= dailyLimit) {
      throw new AppError(
        503,
        'mail_limit',
        'Komoda can’t send any more emails today. Try again tomorrow.',
      );
    }

    store.setValue(SENT_TODAY, { day, count: count + 1 } satisfies SentToday);
  });
}
