import { z } from 'zod';
import { AppError } from '../../../domain/app-error.ts';
import type { AppContext } from '../../context.ts';
import { getCurrentUserId, OWNER } from '../../current-user.ts';
import { createOneTimeToken } from './auth.ts';
import { cleanName, getLocalEmail, getSignInName } from './local-names.ts';
import { needOwner } from './need-owner.ts';
import { addOwnPasswordRoute, OPEN, passwordField, signInWithPassword } from './password.routes.ts';
import { getHeaders, getOrigin, getSessionCookies } from './request.ts';
import { getSignInWay } from './sign-in-way.ts';

const nameField = z
  .string()
  .transform(cleanName)
  .pipe(z.string().min(1, 'Type a name.').max(60, 'This name is too long.'));

const newPerson = z.object({ name: nameField, password: passwordField });

export function addLocalRoutes(context: AppContext) {
  const way = getSignInWay();
  if (way === 'google') {
    return;
  }

  if (way === 'password') {
    addPasswordRoutes(context);
  } else {
    addProfileRoutes(context);
  }

  addPeopleRoutes(context);
}

function addPasswordRoutes(context: AppContext) {
  const { app, log } = context;
  const { local } = context.people;

  app.post('/api/setup', OPEN, async (request, reply) => {
    const { name, password } = newPerson.parse(request.body);
    await local.setUp(name, password);
    await signInWithPassword(context, request, reply, getLocalEmail(name), password);
    return { ok: true };
  });

  app.post('/api/sign-in', OPEN, async (request, reply) => {
    const { name, password } = z
      .object({ name: z.string().max(200), password: z.string().max(200) })
      .parse(request.body);
    const email = local.findEmail(name);
    const isIn = await local.tries.check(email, () =>
      signInWithPassword(context, request, reply, email, password),
    );

    if (!isIn) {
      log.warn({ ip: request.ip }, 'sign-in: wrong name or password');
      throw new AppError(403, 'wrong_password', 'Wrong name or password.');
    }

    return { ok: true };
  });

  addOwnPasswordRoute(context);

  app.post<{ Params: { id: string } }>('/api/people/:id/password', async request => {
    needOwner();
    const { password } = z.object({ password: passwordField }).parse(request.body);

    if (request.params.id === getCurrentUserId()) {
      throw new AppError(400, 'own_password', 'Change your own password under Password.');
    }

    await local.changePassword(request.params.id, password);
    return { ok: true };
  });
}

function addProfileRoutes({ app, auth, people }: AppContext) {
  if (people.local.isNew()) {
    people.local.nameOwner('Me');
  }

  app.post<{ Params: { id: string } }>(
    '/api/profiles/:id',
    { config: { open: true } },
    async (request, reply) => {
      const user = people.local.getOrFail(request.params.id);
      const token = await createOneTimeToken(auth, user.email);
      const address = `${getOrigin(request)}/api/auth/magic-link/verify?token=${token}`;
      const answer = await auth.handler(new Request(address, { headers: getHeaders(request) }));
      if (!answer.ok) {
        throw new AppError(500, 'server', 'Something went wrong. Try again.');
      }

      reply.header('set-cookie', getSessionCookies(request, answer.headers));
      return { ok: true };
    },
  );
}

function addPeopleRoutes({ app, people }: AppContext) {
  const { local } = people;

  app.get('/api/people', async () => {
    needOwner();

    const everybody = local.getAll();
    const names = people.getDistinctNames(everybody.map(user => user.id));

    const data = everybody.map((user, index) => ({
      id: user.id,
      name: names[index],
      signInName: getSignInName(user),
      isOwner: user.id === OWNER,
    }));

    return { data };
  });

  app.post('/api/people', async request => {
    needOwner();

    const { name, password } =
      getSignInWay() === 'password'
        ? newPerson.parse(request.body)
        : { ...z.object({ name: nameField }).parse(request.body), password: undefined };

    return { data: { id: await local.add(name, password) } };
  });

  app.delete<{ Params: { id: string } }>('/api/people/:id', async request => {
    needOwner();

    if (request.params.id === getCurrentUserId()) {
      throw new AppError(400, 'yourself', 'You can’t remove yourself.');
    }

    local.remove(request.params.id);
    return { ok: true };
  });
}
