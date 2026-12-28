// Whose data is being worked on. One app and one database serve everybody, so every read and write asks here for the user.
// The answer is set once, from the session of a request or the owner of a job, and travels with everything that is started from there. Without it nothing can be read or written.
import { AsyncLocalStorage } from 'node:async_hooks';
import { runWithSentChange } from './database/sent-change.ts';

const userStorage = new AsyncLocalStorage<string>();
/** The id of the one who runs the server. Everybody else gets a random one from Better Auth. */
export const OWNER = 'owner';

let testUser: string | undefined;
/** Only for tests that look into the store directly. Nothing in the app calls this. */
export const setTestUser = (user?: string) => {
  testUser = user;
};

export const getCurrentUserId = (): string => {
  const user = userStorage.getStore() ?? testUser;
  if (!user) {
    throw new Error('Nobody is signed in where data was asked for');
  }
  return user;
};
export const runAsUser = <T>(user: string, work: () => T): T =>
  userStorage.run(user, () => runWithSentChange(undefined, work));

/** Something remembered between calls, for each user on their own. */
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
  set value(value: T) {
    this.#byUser.set(getCurrentUserId(), value);
  }
}
