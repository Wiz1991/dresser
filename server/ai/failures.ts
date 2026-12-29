import { APICallError, RetryError } from 'ai';
import { AppError } from '../../domain/app-error.ts';
import type { AppContext } from '../context.ts';
import { type Chosen, markServiceRefused } from './models.ts';
import { USED_UP_BY_PERSON } from './person-uses.ts';

export const NOT_HERE = 'Not set up on this server.';
export const USED_UP = 'The AI credit or limit of this server is used up.';
const AWAY = 'Not available right now. Try again in a few minutes.';
const OFF = 'Not available right now.';
export const SERVICE_PROBLEMS = [USED_UP, AWAY, OFF, ...USED_UP_BY_PERSON];

const CANNOT = {
  images: 'Photos cannot be read on this server.',
  pdf: 'PDFs cannot be read on this server. Take photos of the pages instead.',
  web: NOT_HERE,
  tools: NOT_HERE,
} as const;

export function createUnsupportedError(
  context: AppContext,
  { from, model }: Chosen,
  what: keyof typeof CANNOT,
) {
  context.log.warn({ from, model, what }, 'this model cannot do that');
  return new AppError(409, 'ai_cannot', CANNOT[what]);
}

interface Refusal {
  status: number;
  text: string;
  code: string;
}

const getRoot = (error: unknown) => (RetryError.isInstance(error) ? error.lastError : error);

export function getRefusal(error: unknown): Refusal | null {
  const cause = getRoot(error);
  if (!APICallError.isInstance(cause) || !cause.statusCode) {
    return null;
  }

  const { statusCode: status, message, responseBody = '' } = cause;
  const code = getCodeIn(responseBody);
  return { status, code, text: `${code} ${message} ${responseBody.slice(0, 2000)}` };
}

function getCodeIn(body: string): string {
  try {
    const answer = [JSON.parse(body)].flat()[0];
    const { code, type, status } = answer.error ?? answer;
    const words = [code, type, status].filter(value => typeof value === 'string');
    return words.join(' ').slice(0, 80);
  } catch {
    return '';
  }
}

export const IN_FLIGHT = 'in_flight_budget_exhausted';

export const isOutOfCredit = ({ status, text }: Pick<Refusal, 'status' | 'text'>) =>
  !text.includes(IN_FLIGHT) &&
  (status === 402 ||
    /insufficient_quota|credit balance|billing|exceeded your current quota|api usage limits|enforced_spend_limit_reached|spending cap|credits are depleted|key limit exceeded|openrouter_(key_limit|(guardrail|workspace)_budget)/i.test(
      text,
    ));

export const isUnknownModel = ({ status, text }: Refusal) =>
  status === 404 ||
  /model_not_found|model .{0,80}(does not exist|not found)|not a valid model/i.test(text);

export const isWrongKey = ({ status, text }: Refusal) =>
  status === 401 ||
  (status === 400 && /api.?key/i.test(text)) ||
  (status === 403 && !/moderation|flagged/i.test(text));

export const isSchemaRefused = (error: unknown) => {
  const refused = getRefusal(error);

  return (
    refused?.status === 400 &&
    /schema|output_config|format|citation|json|grammar|invalid argument/i.test(refused.text)
  );
};

const isOpenEnded = ({ from }: Chosen) => from === 'other' || from === 'openrouter';

export function areToolsRefused(error: unknown, model: Chosen) {
  const refused = getRefusal(error);

  return (
    !!refused &&
    isOpenEnded(model) &&
    [400, 404, 422, 501].includes(refused.status) &&
    /\btools?\b|function.?call/i.test(refused.text)
  );
}

export function toAppError(
  context: AppContext,
  error: unknown,
  model: Chosen,
  hadImages = false,
): AppError {
  const cause = getRoot(error);
  if (cause instanceof AppError) {
    return cause;
  }

  const refused = getRefusal(error);
  const name = String((cause as Error)?.name ?? 'error');

  const [status, code, sentence, reason] = refused
    ? explain(refused, hadImages && isOpenEnded(model))
    : createAwayError(
        /^(Timeout|Abort)Error$/.test(name) ? 'took too long' : 'could not be reached',
      );

  const details = refused ? { status: refused.status, code: refused.code } : { err: name };

  context.log[code === 'unreadable' ? 'warn' : 'error'](
    { from: model.from, model: model.model, ...details },
    `the AI service ${reason}`,
  );

  return new AppError(status, code, sentence);
}

type Explanation = [status: number, code: string, sentence: string, reason: string];
const createAwayError = (reason: string): Explanation => [502, 'ai_down', AWAY, reason];

function explain(refused: Refusal, mayBeBlind: boolean): Explanation {
  if (isOutOfCredit(refused)) {
    return [402, 'ai_used_up', USED_UP, 'has no credit left, or the key reached its limit'];
  }
  if (isUnknownModel(refused)) {
    return [409, 'ai_off', OFF, 'says this model is not offered to this key, see AI_MODEL'];
  }
  if (isWrongKey(refused)) {
    return [409, 'ai_off', OFF, 'did not accept the key'];
  }
  if (refused.status >= 500) {
    return createAwayError('failed');
  }
  if (mayBeBlind && /image|vision|multimodal/i.test(refused.text)) {
    return [409, 'ai_cannot', CANNOT.images, 'has no pictures with this model'];
  }
  if (refused.status === 429) {
    return createAwayError('is busy');
  }

  const sentence = 'This could not be read. Try a smaller file or less text.';
  return [422, 'unreadable', sentence, 'did not take the request'];
}

export function canTryNextService(
  context: AppContext,
  what: string,
  { code }: AppError,
  { from }: Chosen,
  models: Chosen[],
): boolean {
  if (code !== 'ai_off' && code !== 'ai_used_up') {
    return false;
  }

  markServiceRefused(from);
  const hasNext = models.at(-1)?.from !== from;
  if (hasNext) {
    context.log.warn({ what, from }, 'the next service in AI_PROVIDER is asked');
  }

  return hasNext;
}
