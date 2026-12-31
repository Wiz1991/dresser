import { AppError } from '@komoda/domain/app-error.ts';
import { z } from 'zod';
import type { AppContext } from '../../context.ts';
import { getCurrentUserId, OWNER } from '../../current-user.ts';
import { hasAccess } from './access.ts';
import { deleteAgain } from './delete-again.ts';
import { deletePerson, handleDeletedFiles } from './delete-person.ts';
import { needOwner } from './need-owner.ts';
import { getHeaders } from './request.ts';

const HOUR = 36e5;

const Confirmed = z.object({
  confirm: z.literal('delete', 'Type "delete" first.'),
});

export function addDeleteRoutes(context: AppContext) {
  const { app, auth, people } = context;

  handleDeletedFiles(context);

  context.jobs.schedule(HOUR, () => {
    if (getCurrentUserId() === OWNER) {
      return deleteAgain(context);
    }
  });

  app.delete(
    '/api/account',
    { config: { rateLimit: { max: 10, timeWindow: '5 minutes' } } },
    async (request, reply) => {
      Confirmed.parse(request.body);
      await deletePerson(context, getCurrentUserId());

      const signedOut = await auth.api
        .signOut({ headers: getHeaders(request), returnHeaders: true })
        .catch(() => null);
      if (signedOut) {
        reply.header('set-cookie', signedOut.headers.getSetCookie());
      }

      return { ok: true };
    },
  );

  app.get('/api/people/removed', async () => {
    needOwner();

    const data = people.getRemoved().map(({ id, name, email }) => ({
      id,
      name: name || email,
      email,
    }));

    return { data };
  });

  app.delete<{ Params: { id: string } }>('/api/people/:id/data', async request => {
    needOwner();

    const { id } = request.params;
    const person = people.getAll().find(user => user.id === id);
    if (!person) {
      throw new AppError(404, 'not_found', 'This person no longer has an account here.');
    }
    if (hasAccess(people.db, person)) {
      throw new AppError(409, 'has_access', 'Remove this person first.');
    }

    await deletePerson(context, id);
    return { ok: true };
  });
}
