import { AppError } from '@komoda/domain/app-error.ts';
import { getCurrentUserId, OWNER } from '../../current-user.ts';

export function needOwner() {
  if (getCurrentUserId() !== OWNER) {
    throw new AppError(403, 'not_owner', 'Only the owner of this server can do this.');
  }
}
