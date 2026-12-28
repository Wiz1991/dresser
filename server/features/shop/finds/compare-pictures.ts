// Does a piece from a shop look as if it belongs to this wardrobe? A model with eyes decides, from two sheets of pictures.

import { AppError } from '../../../../domain/fail.ts';
import { askAI } from '../../../ai/ask.ts';
import { quoteUntrustedText } from '../../../ai/attachments.ts';
import type { AppContext } from '../../../context.ts';
import { contactSheet } from './contact-sheet.ts';
import { COMPARE_PICTURES } from './finds.prompt.ts';
import { CompareReply, type Verdict } from './finds.schema.ts';

export interface Comparison {
  verdict: Verdict;
  reason: string;
}

/** One answer for each picture, in the same order. Undefined where the model gave none, and everywhere when it did not answer: the search is paid for, so its finds are shown without a comparison. */
export async function comparePictures(
  context: AppContext,
  wardrobe: Buffer,
  found: Buffer[],
  styleWords = '',
  /** Who it is for. The answer stays on this server, so this may say more than a search does. */
  profile = '',
): Promise<(Comparison | undefined)[]> {
  if (!found.length) {
    return [];
  }
  try {
    const { pieces } = await askAI(context, {
      what: 'finds:compare',
      job: 'look',
      system: COMPARE_PICTURES,
      images: [wardrobe, await contactSheet(found)],
      text: `First picture: what the person owns. Second picture: ${found.length} pieces from shops, numbered from 1.${styleWords && ` Their style: ${styleWords}`}${profile && `\n${quoteUntrustedText('person', profile)}`}\nJudge every shop piece.`,
      schema: CompareReply,
      maxTokens: 6000,
    });
    return found.map((_, index) => {
      const answer = pieces.find(piece => piece.number === index + 1);
      return answer && { verdict: answer.verdict, reason: answer.reason.trim().slice(0, 120) };
    });
  } catch (error) {
    if (error instanceof AppError) {
      context.log.warn({ code: error.code }, 'finds are not compared with the wardrobe');
      return found.map(() => undefined);
    }
    throw error;
  }
}
