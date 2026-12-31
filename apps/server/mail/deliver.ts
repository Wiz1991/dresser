export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Sender {
  address: string;
  name: string;
}

const TIMEOUT = 15_000;
const CLOUDFLARE = 'https://api.cloudflare.com/client/v4';

export const DELIVERY_SETTINGS = ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_EMAIL_TOKEN'];

export async function deliver(mail: Mail, from: Sender) {
  const [account, token] = DELIVERY_SETTINGS.map(name => process.env[name]?.trim());
  const address = process.env.CLOUDFLARE_BASE_URL || CLOUDFLARE;

  const answer = await fetch(`${address}/accounts/${account}/email/sending/send`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ ...mail, from }),
    signal: AbortSignal.timeout(TIMEOUT),
  });

  if (!answer.ok) {
    throw new Error(`${answer.status} ${getErrorCodes(await answer.text())}`.trim());
  }
}

const getErrorCodes = (text: string) =>
  (text.match(/email\.sending\.error\.[\w.]+/g) ?? []).join(' ');
