import type { TestDresser } from './dresser.ts';

export async function pairTablet(dresser: TestDresser, name?: string) {
  const { code } = (await dresser.post('/api/tablets/code')).body as { code: string };
  const paired = await dresser.call('POST', '/api/tablets/pair', { code, name }, { cookie: '' });
  const cookie = String(paired.headers['set-cookie']).split(';')[0];
  return { code, cookie };
}
