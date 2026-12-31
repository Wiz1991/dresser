import { join } from 'node:path';

export const WORKER = join(import.meta.dirname, '..');
export const SERVER = join(WORKER, '..');
export const ROOT = join(SERVER, '../..');
