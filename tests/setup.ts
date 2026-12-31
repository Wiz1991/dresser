import { OWNER, setTestUser } from '@komoda/server/current-user.ts';
import { OWNER_EMAIL } from './fixtures/session.ts';

process.env.OWNER_EMAIL = OWNER_EMAIL;
process.env.DRESSER_SECRET = 'only-for-tests';

for (const key of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'DRESSER_URL']) {
  delete process.env[key];
}

process.env.RATES_URL = 'http://127.0.0.1:9/no-bank';
setTestUser(OWNER);
