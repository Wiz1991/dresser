import { join } from 'node:path';

export const CLOUDFLARE = join(import.meta.dirname, '..');
export const ROOT = join(CLOUDFLARE, '..');
export const SERVER = join(ROOT, 'server');
