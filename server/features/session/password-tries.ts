import { AppError } from '../../../domain/app-error.ts';

const MOST_WRONG = 20;
const WINDOW = 15 * 60_000;

interface Attempts {
  count: number;
  until: number;
}

export class PasswordTries {
  #byAccount = new Map<string, Attempts>();

  async check(account: string, isRight: () => Promise<boolean>): Promise<boolean> {
    if (!this.#begin(account)) {
      throw new AppError(429, 'slow_down', 'Too many wrong passwords. Wait 15 minutes.');
    }

    const right = await isRight();
    if (right) {
      this.#byAccount.delete(account);
    }

    return right;
  }

  #begin(account: string): boolean {
    const now = Date.now();

    for (const [other, { until }] of this.#byAccount) {
      if (until < now) {
        this.#byAccount.delete(other);
      }
    }

    const tries = this.#byAccount.get(account) ?? { count: 0, until: now + WINDOW };
    if (tries.count >= MOST_WRONG) {
      return false;
    }

    tries.count++;
    this.#byAccount.set(account, tries);
    return true;
  }
}
