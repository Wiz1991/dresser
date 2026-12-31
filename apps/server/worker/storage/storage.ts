let storage: DurableObjectStorage | undefined;

export const setStorage = (opened: DurableObjectStorage) => {
  storage = opened;
};

export function getStorage() {
  if (!storage) {
    throw new Error('The database is not open yet');
  }

  return storage;
}
