import { z } from 'zod';
import { AppError } from '../../../domain/fail.ts';
import type { AppContext } from '../../context.ts';

export const mediaId = z.string().regex(/^m[\w-]{6,40}$/, 'Picture not found');

/** Throws when the picture is not stored here for this person. */
export function requirePicture({ media }: AppContext, id: string) {
  if (!media.getRow(id)) {
    throw new AppError(404, 'not_found', 'Picture gone, take it again');
  }
}
