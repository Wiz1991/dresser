import { randomInt } from 'node:crypto';
import { AppError } from '../../../domain/app-error.ts';

export const CODE_MINUTES = 10;
const WRONG_TRIES = 20;

interface PairingCode {
  userId: string;
  until: number;
  triesLeft: number;
}

export class PairingCodes {
  #codes = new Map<string, PairingCode>();

  create(userId: string): string {
    const now = Date.now();
    this.#forgetExpired(now);
    const code = this.#unusedCode();
    this.#codes.set(code, { userId, until: now + CODE_MINUTES * 60_000, triesLeft: WRONG_TRIES });
    return code;
  }

  claim(code: string): string {
    const found = this.#codes.get(code);

    if (!found || found.until < Date.now()) {
      this.#countWrongTry();
      throw new AppError(403, 'bad_code', 'That code is wrong or has run out. Make a new one.');
    }

    this.#codes.delete(code);
    return found.userId;
  }

  forget(userId: string) {
    for (const [code, entry] of this.#codes) {
      if (entry.userId === userId) {
        this.#codes.delete(code);
      }
    }
  }

  #forgetExpired(now: number) {
    for (const [code, { until }] of this.#codes) {
      if (until < now) {
        this.#codes.delete(code);
      }
    }
  }

  #unusedCode(): string {
    let code: string;

    do {
      code = String(randomInt(100000, 1000000));
    } while (this.#codes.has(code));

    return code;
  }

  #countWrongTry() {
    for (const [code, entry] of this.#codes) {
      entry.triesLeft--;

      if (entry.triesLeft <= 0) {
        this.#codes.delete(code);
      }
    }
  }
}
