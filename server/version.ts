import { readFileSync } from 'node:fs';
import { PACKAGE_FILE } from './paths.ts';

export function readVersion(): string {
  try {
    return JSON.parse(readFileSync(PACKAGE_FILE, 'utf8')).version;
  } catch {
    return '';
  }
}
