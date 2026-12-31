export interface StoredFile {
  key: string;
  bytes: number;
  at: number;
}

export interface Span {
  from: number;
  to: number;
}

export class StorageUnavailable extends Error {
  status = 503;
  code = 'storage';
  why: string;

  constructor(message: string, why = '') {
    super(message);
    this.why = why;
  }
}

export const isStorageUnavailable = (error: unknown): error is StorageUnavailable =>
  error instanceof StorageUnavailable;

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
  eml: 'message/rfc822',
};

export function getContentType(key: string) {
  const extension = /\.(\w+)$/.exec(key)?.[1] ?? '';
  return TYPES[extension] ?? 'application/octet-stream';
}

export const isSafeKey = (key: string) =>
  key.length <= 900 && /^(?:[\w-][\w.-]*\/)*[\w-][\w.-]*$/.test(key);

export function checkKey(key: string) {
  if (!isSafeKey(key)) {
    throw new Error(`Not a storage key: ${key.slice(0, 80)}`);
  }

  return key;
}

export function getUserFolder(user: string) {
  if (!/^[\w-]{1,80}$/.test(user)) {
    throw new Error('Not a user id');
  }

  return `u/${user}/`;
}
