import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

interface Task {
  id: string;
  name: string;
}

const taskStorage = new AsyncLocalStorage<Task>();

export const runAsTask = <T>(name: string, work: () => T): T =>
  taskStorage.run({ id: randomUUID(), name }, work);

export const getCurrentTask = (): Task =>
  taskStorage.getStore() ?? { id: randomUUID(), name: 'other' };
