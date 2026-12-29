import { AppError } from '../../../domain/app-error.ts';
import { NOT_HERE } from '../../ai/failures.ts';
import type { AppContext } from '../../context.ts';
import { requireBodyConsent } from '../session/body-consent.ts';

export const NOT_YET = {
  adult: () =>
    new AppError(
      409,
      'confirm_adult',
      'First confirm that the photos show you, and that you are an adult.',
    ),
  photo: () => new AppError(409, 'no_photo', 'Add a photo of yourself, head to toe, first.'),
  key: () => new AppError(409, 'no_images', NOT_HERE),
};

export function requireAdult({ store }: AppContext) {
  if (store.getSettings().adultConfirmed !== true) {
    throw NOT_YET.adult();
  }

  requireBodyConsent(store);
}
