import { AppError } from '../../domain/app-error.ts';
import { NOT_HERE } from './failures.ts';
import { getModelChoices } from './models.ts';

export const hasAI = () => getModelChoices().length > 0;
export const hasSearch = () => !!getModelChoices({ web: true })[0]?.can.web;

export function requireAI() {
  if (!hasAI()) {
    throw new AppError(409, 'no_ai', NOT_HERE);
  }
}

export function requireSearch() {
  if (!hasSearch()) {
    throw new AppError(409, 'no_ai', NOT_HERE);
  }
}
