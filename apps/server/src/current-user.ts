import { AsyncLocalStorage } from 'node:async_hooks';
import { runWithSentChange } from './database/sent-change.ts';

const userStorage = new AsyncLocalStorage<string>();
export const OWNER = 'owner';

let testUser: string | undefined;

export const setTestUser = (user?: string) => {
  testUser = user;
};

export const findCurrentUserId = () => userStorage.getStore() ?? testUser;

export const getCurrentUserId = (): string => {
  const user = findCurrentUserId();
  if (!user) {
    throw new Error('Nobody is signed in where data was asked for');
  }

  return user;
};

export const runAsUser = <T>(user: string, work: () => T): T =>
  userStorage.run(user, () => runWithSentChange(undefined, work));

export class PerUser<T> {
  #byUser = new Map<string, T>();
  createValue: () => T;

  constructor(make: () => T) {
    this.createValue = make;
  }

  get value(): T {
    const user = getCurrentUserId();
    let value = this.#byUser.get(user);

    if (value === undefined) {
      value = this.createValue();
      this.#byUser.set(user, value);
    }

    return value;
  }

  forget() {
    this.#byUser.delete(getCurrentUserId());
  }

  set value(value: T) {
    this.#byUser.set(getCurrentUserId(), value);
  }
}
