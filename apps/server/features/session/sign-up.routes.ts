import { AppError } from '@komoda/domain/app-error.ts';
import { DAY } from '@komoda/domain/time.ts';
import { z } from 'zod';
import type { AppContext } from '../../context.ts';
import { getCurrentUserId, OWNER, runAsUser } from '../../current-user.ts';
import { PLANS } from '../../server-settings.ts';
import { hasAccess } from './access.ts';
import { isAllowed } from './addresses.ts';
import { deleteEmptyPerson } from './delete-person.ts';
import { needOwner } from './need-owner.ts';
import { getPlan, setPlan } from './plan.ts';
import { getHeaders } from './request.ts';
import { getSignInWay } from './sign-in-way.ts';
import { agree, forgetSignUp, getSignUp, mustAgree, type SignUp } from './sign-up.ts';

const HOUR = 36e5;
const BEFORE_AGREEING = { config: { beforeAgreeing: true } };

const Agreed = z.object({
  adult: z.literal(true, 'Komoda is for people aged 18 and over.'),
  terms: z.literal(true, 'Agree to the terms first.'),
});

export function addSignUpRoutes(context: AppContext) {
  settleUnfinishedSignUps(context);

  if (getSignInWay() !== 'google') {
    return;
  }

  addAgreementRoutes(context);
  addSignedUpPeopleRoutes(context);

  context.jobs.schedule(
    HOUR,
    () => {
      if (getCurrentUserId() === OWNER) {
        return deleteUnfinishedSignUps(context);
      }
    },
    40_000,
  );
}

function settleUnfinishedSignUps(context: AppContext) {
  const { people, store } = context;
  const isWithGoogle = getSignInWay() === 'google';

  for (const { id, email } of people.getAll()) {
    if (!isUnfinished(getSignUp(store.db, id))) {
      continue;
    }

    if (!isWithGoogle) {
      deleteEmptyPerson(context, id);
    } else if (isAllowed(email)) {
      forgetSignUp(store, id);
    }
  }
}

const isUnfinished = (signUp: SignUp | null) => !!signUp && !signUp.agreed;

export function deleteUnfinishedSignUps(context: AppContext, now = Date.now()) {
  const { people, store } = context;

  for (const { id, email } of people.getAll()) {
    const signUp = getSignUp(store.db, id);
    const isTooOld = !!signUp && now - signUp.at > DAY;

    if (isUnfinished(signUp) && isTooOld && !isAllowed(email)) {
      deleteEmptyPerson(context, id);
    }
  }
}

function addAgreementRoutes(context: AppContext) {
  const { app, auth, store } = context;

  app.post('/api/agreement', BEFORE_AGREEING, async request => {
    Agreed.parse(request.body);
    agree(store, getCurrentUserId());
    return { ok: true };
  });

  app.delete('/api/agreement', BEFORE_AGREEING, async (request, reply) => {
    const userId = getCurrentUserId();
    if (!mustAgree(store.db, userId)) {
      throw new AppError(409, 'agreed', 'You have agreed already. Use Delete account instead.');
    }

    deleteEmptyPerson(context, userId);

    const signedOut = await auth.api
      .signOut({ headers: getHeaders(request), returnHeaders: true })
      .catch(() => null);
    if (signedOut) {
      reply.header('set-cookie', signedOut.headers.getSetCookie());
    }

    return { ok: true };
  });
}

function addSignedUpPeopleRoutes({ app, people, store, analytics }: AppContext) {
  const isSignedUp = (user: { id: string; email: string }) =>
    !!getSignUp(people.db, user.id) && !isAllowed(user.email) && hasAccess(people.db, user);

  app.get('/api/people/signed-up', async () => {
    needOwner();

    const data = people
      .getAll()
      .filter(isSignedUp)
      .map(({ id, name, email }) => {
        const plan = runAsUser(id, () => getPlan(store));
        return { id, name: name || email, email, ...(plan && { plan }) };
      });

    return { data };
  });

  const getSignedUp = (id: string) => {
    const person = people.getAll().find(user => user.id === id);
    if (!person || !isSignedUp(person)) {
      throw new AppError(404, 'not_found', 'This person didn’t sign up here.');
    }

    return person;
  };

  app.put<{ Params: { id: string } }>('/api/people/:id/plan', async request => {
    needOwner();

    const person = getSignedUp(request.params.id);
    const { plan } = z.object({ plan: z.enum(PLANS) }).parse(request.body);
    setPlan(store, person.id, plan);
    runAsUser(person.id, () => analytics.capture('paid plan changed', { plan }));
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>('/api/people/:id', async request => {
    needOwner();

    people.local.remove(getSignedUp(request.params.id).id);
    return { ok: true };
  });
}
