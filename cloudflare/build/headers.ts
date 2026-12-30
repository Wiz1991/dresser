import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getSecurityHeaders, HTTPS_ONLY } from '../../server/http/security-headers.ts';
import { ROOT } from './places.ts';

const toLines = (headers: Record<string, string>) =>
  Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`);

export function writeHeaders() {
  const lines = [
    '/*',
    ...toLines({ ...getSecurityHeaders({ hasBotCheck: true }), ...HTTPS_ONLY }),
    '/assets/*',
    ...toLines({ 'cache-control': 'public, max-age=31536000, immutable' }),
  ];

  writeFileSync(join(ROOT, 'dist/_headers'), `${lines.join('\n')}\n`);
}
