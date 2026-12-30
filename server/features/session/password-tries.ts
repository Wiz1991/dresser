import { AppError } from '../../../domain/app-error.ts';
import { TryCounter } from './try-counter.ts';

const MOST_WRONG = 20;
const WINDOW = 15 * 60_000;

export class PasswordTries {
  #tries = new TryCounter(MOST_WRONG, WINDOW);

  async check(account: string, isRight: () => Promise<boolean>): Promise<boolean> {
    if (!this.#tries.begin(account)) {
      throw new AppError(429, 'slow_down', 'Too many wrong passwords. Wait 15 minutes.');
    }

    const right = await isRight();
    if (right) {
      this.#tries.forget(account);
    }

    return right;
  }
}
