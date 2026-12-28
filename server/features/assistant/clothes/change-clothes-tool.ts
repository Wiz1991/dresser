// The tool a model changes facts about a garment with.
import { z } from 'zod';
import { OCCASION_INFO } from '../../../../domain/clothes/occasions.ts';
import { AppError } from '../../../../domain/fail.ts';
import { STAIN_NAMES } from '../../../../domain/laundry/stains.ts';
import type { AssistantAction } from '../actions/action.ts';
import { isFromMessage } from '../memory-tools.ts';
import { createTool, optional, optionalText, style, type Turn } from '../turn.ts';
import { runAction, SaidPieces } from './mentioned-items.ts';

const Request = z.object({
  pieces: SaidPieces,
  only_at_home: optional(z.boolean()).describe(
    'Ruined, stained for good or worn out: from now on only for at home. False takes that back',
  ),
  stain: optional(z.enum([...STAIN_NAMES, 'none'])).describe(
    'What made a new stain that has to come out in the wash. none: it is gone. The Laundry page then says how to treat it',
  ),
  fits_now: optional(z.enum(['good', 'snug', 'small', 'loose', 'big'])),
  name: optional(optionalText(120)),
  size: optional(optionalText(40)),
  note: optional(optionalText(300)),
  add_tag: optional(optionalText(40)),
  remove_tag: optional(optionalText(40)),
  look: optional(optionalText(300)).describe(
    'One plain sentence on what it looks like, only when the person describes it',
  ),
  style: optional(style).describe('Only when the person says what style it belongs to'),
  they_call_it: optional(optionalText(60)).describe(
    'Their own name for this one garment, in their words: "my Berlin shirt". Only when they say in their last message that they call it so',
  ),
  no_longer_called: optional(optionalText(60)),
});
type Request = z.output<typeof Request>;

export const createChangeClothesTool = (turn: Turn) =>
  createTool(
    turn,
    'Change what is known about a garment. Give only what changes.',
    Request,
    request => {
      if (request.they_call_it && request.pieces.length > 1) {
        throw new AppError(400, 'invalid', 'A name of their own belongs to one garment.');
      }
      if (request.they_call_it && !isFromMessage(turn.message, request.they_call_it)) {
        throw new AppError(
          400,
          'not_said',
          'The person did not call it that in their last message.',
        );
      }
      const changes = changesIn(request);
      if (!Object.keys(changes).length) {
        throw new AppError(400, 'invalid', 'Nothing to change was given.');
      }
      return runAction(turn, { do: 'set', ...changes }, request.pieces);
    },
  );

/** Only what was given: a field that is there changes the garment. */
const changesIn = (request: Request): Omit<Extract<AssistantAction, { do: 'set' }>, 'do'> => ({
  ...(request.only_at_home != null && { home: request.only_at_home }),
  ...(request.stain && { stain: request.stain }),
  ...(request.fits_now && { fits: request.fits_now }),
  ...(request.name && { name: request.name }),
  ...(request.size && { size: request.size }),
  ...(request.note && { note: request.note }),
  ...(request.add_tag && { tag: request.add_tag }),
  ...(request.remove_tag && { untag: request.remove_tag }),
  ...(request.look && { look: request.look }),
  ...(request.style && { style: OCCASION_INFO[request.style].label }),
  ...(request.they_call_it && { call: request.they_call_it }),
  ...(request.no_longer_called && { uncall: request.no_longer_called }),
});
