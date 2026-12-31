import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { Store } from './store/store.ts';

type SecretName = 'mail' | 'calendar' | 'vapid' | 'ntfy';

const CIPHER = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;

function getMasterSecret() {
  const secret = process.env.DRESSER_SECRET;
  if (!secret) {
    throw new Error('DRESSER_SECRET is missing. Everything private is encrypted with it.');
  }

  return secret;
}

const deriveKey = (use: string) => createHash('sha256').update(`${use}:${getMasterSecret()}`);

export const getAuthSecret = () => deriveKey('dresser-auth').digest('hex');

export class Secrets {
  #key: Buffer;
  store: Store;

  constructor(store: Store) {
    this.store = store;
    this.#key = deriveKey('dresser').digest();
  }

  get(name: SecretName): string | null {
    const stored = this.store.getValue<string>('secret:' + name);
    if (!stored) {
      return null;
    }

    try {
      return this.#decrypt(stored);
    } catch {
      return null;
    }
  }

  json<T>(name: SecretName): T | null {
    const text = this.get(name);

    try {
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  }

  set(name: SecretName, value: string | null) {
    this.store.setValue('secret:' + name, value ? this.#encrypt(value) : null);
  }

  has(name: SecretName) {
    return !!this.get(name);
  }

  #encrypt(text: string) {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(CIPHER, this.#key, iv);
    const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
  }

  #decrypt(stored: string) {
    const bytes = Buffer.from(stored, 'base64');
    const textStart = IV_BYTES + TAG_BYTES;
    const decipher = createDecipheriv(CIPHER, this.#key, bytes.subarray(0, IV_BYTES));
    decipher.setAuthTag(bytes.subarray(IV_BYTES, textStart));
    const text = Buffer.concat([decipher.update(bytes.subarray(textStart)), decipher.final()]);
    return text.toString('utf8');
  }
}
