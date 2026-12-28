export function readStored(key: string, storage: () => Storage = () => localStorage) {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(
  key: string,
  text: string | null,
  storage: () => Storage = () => localStorage,
) {
  try {
    if (text) {
      storage().setItem(key, text);
    } else {
      storage().removeItem(key);
    }
  } catch {}
}

export const createTabStorage = () => sessionStorage;
