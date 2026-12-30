import { z } from 'zod';
import { AppError } from '../../../domain/app-error.ts';
import type { AppContext } from '../../context.ts';
import { getListedEmail } from './addresses.ts';
import { refuseBots } from './bot-check.ts';
import { createCodeSender } from './email-codes.ts';
import {
  addOwnPasswordRoute,
  OPEN,
  passwordField,
  rethrowDiskFull,
  signInWithPassword,
} from './password.routes.ts';
import { getHeaders } from './request.ts';
import { hasEmailSignIn } from './sign-in-way.ts';

const emailField = z
  .string()
  .trim()
  .max(200)
  .pipe(z.email('Type an email address.'))
  .transform(getListedEmail);

const codeField = z
  .string()
  .transform(code => code.replace(/\s/g, ''))
  .pipe(z.string().regex(/^\d{6}$/, 'The code has 6 digits.'));

export function addEmailRoutes(context: AppContext) {
  if (!hasEmailSignIn()) {
    return;
  }

  const { app, auth, people, log } = context;
  const { local } = people;
  const sendCode = createCodeSender(context);

  app.post('/api/email/code', OPEN, async request => {
    const { email, person } = z
      .object({ email: emailField, person: z.string().optional() })
      .parse(request.body);

    await refuseBots(request, person);
    await sendCode(email);
    return { ok: true };
  });

  app.post('/api/email/account', OPEN, async (request, reply) => {
    const { email, code, password } = z
      .object({ email: emailField, code: codeField, password: passwordField })
      .parse(request.body);

    const proven = await auth.api
      .signInEmailOTP({ body: { email, otp: code }, headers: getHeaders(request) })
      .catch(rethrowDiskFull);

    if (!proven) {
      log.warn({ ip: request.ip }, 'sign-in: wrong code');
      throw new AppError(403, 'wrong_code', 'This code is wrong or too old. Get a new one.');
    }

    await local.changePassword(proven.user.id, password);
    await signInWithPassword(context, request, reply, email, password);
    return { ok: true };
  });

  app.post('/api/email/sign-in', OPEN, async (request, reply) => {
    const { email, password } = z
      .object({ email: emailField, password: z.string().max(200) })
      .parse(request.body);

    const isIn = await local.tries.check(email, () =>
      signInWithPassword(context, request, reply, email, password),
    );

    if (!isIn) {
      log.warn({ ip: request.ip }, 'sign-in: wrong email or password');
      throw new AppError(403, 'wrong_password', 'Wrong email or password.');
    }

    return { ok: true };
  });

  addOwnPasswordRoute(context);
}
