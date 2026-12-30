import type { FastifyRequest } from 'fastify';
import type { LogFn, LoggerOptions } from 'pino';
import { cleanMessage, cleanText } from './analytics/private-details.ts';

const DEEPEST_CAUSE = 3;

type LoggedError = Error & { code?: string; statusCode?: number };

const clean = (value: unknown) => (typeof value === 'string' ? cleanText(value) : value);

const getFrames = (stack = '') => stack.split('\n').filter(line => /^\s+at /.test(line));

function describeError(error: unknown, depth = 0): unknown {
  if (!(error instanceof Error)) {
    return clean(error);
  }

  const { name, code, statusCode, message, stack, cause } = error as LoggedError;

  return {
    type: name,
    code,
    statusCode,
    message: cleanMessage(message),
    stack: getFrames(stack).join('\n'),
    cause: cause && depth < DEEPEST_CAUSE ? describeError(cause, depth + 1) : undefined,
  };
}

const describeRequest = ({ method, url }: FastifyRequest) => ({ method, url: url?.split('?')[0] });

const cleanValues = (values: object) =>
  Object.fromEntries(Object.entries(values).map(([name, value]) => [name, clean(value)]));

function nameError(args: unknown[]) {
  const [first, text] = args;
  const error = first instanceof Error ? first : (first as { err?: unknown } | undefined)?.err;

  return error instanceof Error && text === undefined ? [first, error.message] : args;
}

export const LOG = {
  serializers: { err: describeError, req: describeRequest },
  formatters: { log: cleanValues },
  hooks: {
    logMethod(args: unknown[], write: LogFn) {
      write.apply(this, nameError(args).map(clean) as Parameters<LogFn>);
    },
  },
} satisfies LoggerOptions;
