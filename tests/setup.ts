// Most tests look into the store of the owner directly. The two about who may see what (people, security) switch this off again.
import { OWNER, setTestUser } from '../server/current-user.ts';
import { OWNER_EMAIL } from './fixtures/session.ts';

process.env.OWNER_EMAIL = OWNER_EMAIL;
for (const key of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'DRESSER_SECRET', 'DRESSER_URL']) {
  delete process.env[key];
}
process.env.RATES_URL = 'http://127.0.0.1:9/no-bank'; // the tests about prices bring their own
setTestUser(OWNER);
