// Connecting a mailbox, and asking for a look at it.
import { z } from 'zod';
import { AppError } from '../../../domain/fail.ts';
import type { AppContext } from '../../context.ts';
import { setIntegrationStatus } from '../../integrations.ts';
import { disconnectGmail, hasGmail } from './gmail.ts';
import { hasMail } from './mail.ts';
import { checkMailbox, getMailHost, type MailLogin } from './mailbox.ts';
import { LIMITED, STRICTLY_LIMITED } from './request-limits.ts';

const LoginBody = z.object({
  host: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9.-]{3,200}$/, 'That is not the name of a mail server.')
    .optional(),
  port: z.number().int().min(1).max(65535).optional(),
  user: z.string().trim().min(3).max(200),
  pass: z.string().min(1, 'The password is missing.').max(400),
  tls: z.boolean().optional(),
});
const ScanBody = z.object({ months: z.number().int().min(1).max(120).optional() });

export function mailRoutes(context: AppContext) {
  loginRoutes(context);
  gmailRoutes(context);
  const { app, store, jobs } = context;

  app.post('/api/mail/scan', LIMITED, async request => {
    const { months } = ScanBody.parse(request.body ?? {});
    if (!hasMail(context)) {
      throw new AppError(409, 'no_mail', 'Connect a mailbox in Settings first.');
    }
    const busy = jobs.getOpenJobs('mail.scan').some(job => job.state === 'running');
    if (!busy) {
      jobs.clear('mail.scan');
      jobs.add('mail.scan', { months, quiet: true }, { key: 'mail.scan' });
      setIntegrationStatus(context, 'mail', 'on', 'Looking for order emails');
    }
    return { ok: true, rev: store.getRevision(), data: { busy } };
  });
}

/** Any mailbox, with its own password. */
function loginRoutes(context: AppContext) {
  const { app, store, jobs, secrets } = context;

  app.get('/api/mail', async () => {
    const login = secrets.json<MailLogin>('mail');
    if (!login) {
      return { data: { set: false } };
    }
    const { host, port, user, tls } = login;
    return {
      data: { set: true, host, port, user, tls, last: store.getValue<number>('mail:last') },
    };
  });

  app.put('/api/mail', STRICTLY_LIMITED, async request => {
    const login = loginFrom(LoginBody.parse(request.body));
    const { messages } = await checkMailbox(login);
    const before = secrets.json<MailLogin>('mail');
    store.change(() => {
      secrets.set('mail', JSON.stringify(login));
      if (before?.user !== login.user) {
        store.setValue('mail:last', null);
      }
    });
    setIntegrationStatus(context, 'mail', 'on', 'Connected');
    return {
      ok: true,
      rev: store.getRevision(),
      data: { host: login.host, user: login.user, messages },
    };
  });

  app.delete('/api/mail', async () => {
    store.change(() => {
      secrets.set('mail', null);
      store.setValue('mail:cursor', null);
      store.setValue('mail:last', null);
      jobs.cancel('mail.scan');
    });
    setIntegrationStatus(context, 'mail', hasGmail(context) ? 'on' : 'off');
    return { ok: true, rev: store.getRevision() };
  });
}

function loginFrom({ user, pass, port, tls, ...body }: z.infer<typeof LoginBody>): MailLogin {
  const host = body.host ?? getMailHost(user);
  if (!host) {
    throw new AppError(
      400,
      'mail_host',
      'Which mail server is it? It usually looks like imap.example.com.',
    );
  }
  // these show their app passwords with spaces in them
  const hasSpacedPasswords = /gmail|google|icloud|mail\.me|yahoo/.test(host);
  return {
    host,
    port: port ?? 993,
    user,
    pass: hasSpacedPasswords ? pass.replace(/\s/g, '') : pass,
    tls: tls ?? port !== 143,
  };
}

/** Gmail, with Google's permission. */
function gmailRoutes(context: AppContext) {
  const { app, store, jobs, secrets } = context;

  // somebody came back from Google's page with the permission
  app.server.on('dresser:google', (part: string) => {
    const isConnected =
      store.getValue('mail:address') && store.get('integration', 'mail')?.state === 'on';
    if (part !== 'mail' || isConnected) {
      return; // it was the calendar that was connected
    }
    jobs.clear('mail.gmail');
    jobs.add('mail.gmail', {}, { key: 'mail.gmail' });
  });

  app.delete('/api/google/mail', async () => {
    await disconnectGmail(context);
    store.change(() => {
      store.setValue('mail:address', null);
      store.setValue('mail:gmail', null);
      if (!secrets.has('mail')) {
        store.setValue('mail:last', null);
      }
      jobs.cancel('mail.scan');
    });
    setIntegrationStatus(context, 'mail', secrets.has('mail') ? 'on' : 'off');
    return { ok: true, rev: store.getRevision() };
  });
}
