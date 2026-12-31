import { AppError } from '@komoda/domain/app-error.ts';
import { mentionsOnlyUnderwear } from '@komoda/domain/clothes/garment-words.ts';
import { NOT_KEPT } from '@komoda/domain/clothes/kinds.ts';
import type { Draft } from '@komoda/domain/types.ts';
import { parseWebUrl } from '@komoda/domain/web-address.ts';
import { z } from 'zod';
import type { AppContext } from '../../context.ts';
import { createDraft, updateDraft } from './intake/drafts.ts';
import { findLink } from './intake/shared-link.ts';
import { getProductCode } from './product-code.ts';
import { LIMITED } from './request-limits.ts';

const LookupBody = z.object({
  text: z.string().trim().min(2, 'Type a link, a code or a few words.').max(60_000),
  draft: z.string().max(40).optional(),
});

export function lookupRoutes(context: AppContext) {
  context.app.post('/api/lookup', LIMITED, async request => {
    const { text, draft } = LookupBody.parse(request.body);
    return lookUp(context, text, draft);
  });
}

export function lookUp(context: AppContext, text: string, draftId?: string) {
  const { store, jobs } = context;
  const link = findLink(text);

  if (link) {
    parseWebUrl(link);
  } else if (text.length < 300 && mentionsOnlyUnderwear(text)) {
    throw new AppError(422, 'not_kept', NOT_KEPT);
  }

  const draft = draftId
    ? startAgain(context, store.getOrFail('draft', draftId))
    : startWith(context, text, !!link || text.length > 300);

  jobs.add('draft.link', { id: draft.id, text });
  return { ok: true, rev: store.getRevision(), data: draft };
}

const startAgain = (context: AppContext, { id, item, notes }: Draft) =>
  updateDraft(context, id, {
    state: 'working',
    step: 'Starting',
    error: undefined,
    notes: item.photos?.label
      ? notes?.filter(note => !/does not let this server|blocks this server/.test(note))
      : undefined,
    candidates: undefined,
  })!;

function startWith(context: AppContext, text: string, isPage: boolean) {
  const code = isPage ? null : getProductCode(text);

  return createDraft(context, {
    from: isPage ? 'link' : 'code',
    step: 'Starting',
    ...(code && { item: { code: code.code, src: { code: 'label' } } }),
  });
}
