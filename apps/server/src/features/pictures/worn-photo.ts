import { openImage } from '@komoda/images/open-image.ts';
import { z } from 'zod';
import { askAI } from '../../ai/ask.ts';
import { hasReader } from '../../ai/language.ts';
import type { AppContext } from '../../context.ts';

const Answer = z.object({ worn: z.boolean() });

const QUESTION =
  'worn: true when a person wears the clothes in this photo, also when only a part of the person can be seen. false when they lie flat, hang, or a hand only holds them.';

const LONGEST = 768;

export async function isWornInPhoto(context: AppContext, photo: Buffer): Promise<boolean> {
  if (!hasReader(context)) {
    return false;
  }

  try {
    const small = await openImage(photo)
      .rotate()
      .resize({ width: LONGEST, height: LONGEST, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();

    const { worn } = await askAI(context, {
      what: 'judge',
      job: 'look',
      images: [small],
      schema: Answer,
      text: QUESTION,
    });

    return worn;
  } catch (error) {
    context.log.warn({ err: String((error as Error)?.message) }, 'worn or not could not be told');
    return false;
  }
}
