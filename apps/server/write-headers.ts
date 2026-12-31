import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getSecurityHeaders, HTTPS_ONLY } from './src/http/security-headers.ts';

const SCREENS = join(import.meta.dirname, '../web/dist');

const toLines = (headers: Record<string, string>) =>
  Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`);

export function writeHeaders() {
  const lines = [
    '/*',
    ...toLines({ ...getSecurityHeaders({ hasBotCheck: true }), ...HTTPS_ONLY }),
    '/assets/*',
    ...toLines({ 'cache-control': 'public, max-age=31536000, immutable' }),
  ];

  writeFileSync(join(SCREENS, '_headers'), `${lines.join('\n')}\n`);
}
