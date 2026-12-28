import { AppError } from '../../../../domain/app-error.ts';
import { askAI } from '../../../ai/ask.ts';
import { quoteUntrustedText } from '../../../ai/attachments.ts';
import type { AppContext } from '../../../context.ts';
import { createContactSheet } from './contact-sheet.ts';
import { COMPARE_PICTURES } from './finds.prompt.ts';
import { CompareReply, type Verdict } from './finds.schema.ts';

export interface Comparison {
  verdict: Verdict;
  reason: string;
}

export async function comparePictures(
  context: AppContext,
  wardrobe: Buffer,
  found: Buffer[],
  styleWords = '',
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
      images: [wardrobe, await createContactSheet(found)],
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
