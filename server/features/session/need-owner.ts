import { AppError } from '../../../domain/app-error.ts';
import { getCurrentUserId, OWNER } from '../../current-user.ts';
import { getSignInWay } from './sign-in-way.ts';

export function needOwner() {
  if (getSignInWay() !== 'none' && getCurrentUserId() !== OWNER) {
    throw new AppError(403, 'not_owner', 'Only the owner of this server can do this.');
  }
}
