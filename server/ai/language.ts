// The only door to a language model, whichever service it runs on: ask() for one question with checked JSON, talk() for a conversation.
import { AppError } from '../../domain/fail.ts';
import { NOT_HERE } from './failures.ts';
import { getModelChoices } from './models.ts';

/** This deployment has a model that reads. */
export const hasAI = () => getModelChoices().length > 0;
/** It can search the web as well. */
export const hasSearch = () => !!getModelChoices({ web: true })[0]?.can.web;

/** For a request that is of no use without a model. */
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
