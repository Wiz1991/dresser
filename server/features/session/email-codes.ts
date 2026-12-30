import { AppError } from '../../../domain/app-error.ts';
import type { AppContext } from '../../context.ts';
import { sendMail } from '../../mail/send-mail.ts';
import { getMailbox } from './addresses.ts';
import { CODE_MINUTES, mayEnter } from './auth.ts';
import { TryCounter } from './try-counter.ts';

const HOUR = 36e5;
const MOST_CODES = 5;

export function createCodeSender(context: AppContext) {
  const { auth, store } = context;
  const sent = new TryCounter(MOST_CODES, HOUR);

  return async (email: string) => {
    if (!mayEnter(store.db, email)) {
      return;
    }
    if (!sent.begin(getMailbox(email))) {
      throw new AppError(429, 'slow_down', 'Too many codes for this address. Wait an hour.');
    }

    const code = await auth.api.createVerificationOTP({ body: { email, type: 'sign-in' } });
    await sendMail(context, { to: email, ...writeCodeMail(code) });
  };
}

function writeCodeMail(code: string) {
  const intro = 'Type this code in Komoda to choose your password:';

  const rest = [
    `It works for ${CODE_MINUTES} minutes. Give it to nobody.`,
    'You didn’t ask for a code? Then you can ignore this email.',
  ];

  return {
    subject: `${code} is your Komoda code`,
    text: [intro, code, ...rest].join('\n\n'),
    html: [
      '<div style="font:16px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;max-width:440px">',
      `<p>${intro}</p>`,
      `<p style="font-size:32px;font-weight:600;letter-spacing:4px">${code}</p>`,
      ...rest.map(line => `<p>${line}</p>`),
      '</div>',
    ].join(''),
  };
}
