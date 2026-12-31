import type { Draft } from '@komoda/domain/types.ts';
import type { FastifyRequest } from 'fastify';
import type { AppContext } from '../context.ts';
import { FACTS } from '../features/capture/merge-facts.ts';
import type { Properties } from './analytics.ts';

type Sent = Record<string, any>;

interface Asked {
  body: Sent;
  id: string;
  context: Pick<AppContext, 'store' | 'people'>;
  request: FastifyRequest;
}

const listNames = (value: unknown) =>
  value && typeof value === 'object' ? Object.keys(value).sort() : [];

const DETAILS: Record<string, (asked: Asked) => Properties | undefined> = {
  'POST /api/agreement': ({ request, context: { people } }) => ({
    way: people.local.hasPassword(request.me!) ? 'email' : 'google',
  }),
  'POST /api/drafts/:id/accept': ({ body, id, context: { store } }) => {
    const draft = store.get('draft', id);
    return draft && { ...describeReading(draft, body.item), isMerged: !!body.into };
  },
  'DELETE /api/drafts/:id': ({ id, context: { store } }) => {
    const draft = store.get('draft', id);
    return draft && { from: draft.from, state: draft.state };
  },
  'POST /api/wear': ({ body }) => ({
    pieces: body.ids?.length,
    isChange: !!body.change,
    isPlanned: !!body.planId,
    isFirstOffer: !body.passed?.length,
  }),
  'PATCH /api/items/:id': ({ body }) => ({ fields: listNames(body) }),
  'POST /api/flatlays/:id/choose': ({ body }) => ({ isKept: !!body.media }),
  'PATCH /api/tryon/:id': ({ body }) => ({ isKept: !!body.keep }),
  'PATCH /api/deals/:id': ({ body }) => ({ answer: body.state, reason: body.refused }),
  'PATCH /api/settings': ({ body }) => ({ fields: listNames(body) }),
};

const MINUTE = 60_000;

function describeReading({ from, item, created }: Draft, edits: unknown): Properties {
  const { src = {} } = item;
  const had = item as Sent;
  const typed = (edits ?? {}) as Sent;

  const isCorrected = (fact: string) =>
    src[fact as keyof typeof src] === 'you' ||
    (had[fact] !== undefined &&
      typed[fact] !== undefined &&
      JSON.stringify(typed[fact]) !== JSON.stringify(had[fact]));

  const corrected = FACTS.filter(isCorrected);

  return {
    from,
    corrected,
    corrections: corrected.length,
    minutes: Math.round((Date.now() - created) / MINUTE),
  };
}

export function describeAction(
  context: Asked['context'],
  action: string,
  request: FastifyRequest,
): Properties {
  try {
    const body = (request.body ?? {}) as Sent;
    const { id = '' } = (request.params ?? {}) as { id?: string };
    return DETAILS[action]?.({ body, id, context, request }) ?? {};
  } catch {
    return {};
  }
}
