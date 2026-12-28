// A link, a code or a few words that somebody typed or shared, turned into a draft.
import { z } from 'zod';
import { mentionsOnlyUnderwear } from '../../../domain/clothes/garment-words.ts';
import { NOT_KEPT } from '../../../domain/clothes/kinds.ts';
import { AppError } from '../../../domain/fail.ts';
import type { Draft } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { parseWebUrl } from '../../http/safe-fetch.ts';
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

/** Starts looking for what the text stands for, in a new draft or once more in one that is there. */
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
    // what the label left in doubt still is; what an earlier shop answered is not
    notes: item.photos?.label
      ? notes?.filter(note => !note.includes('does not let this server'))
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
