import { type Tool, type ToolSet, tool } from 'ai';
import { z } from 'zod';
import { AppError } from '../../../domain/app-error.ts';
import { OCCASIONS } from '../../../domain/clothes/occasions.ts';
import { createLocalTime, DAY, getLocalDate } from '../../../domain/time.ts';
import type {
  ChatAsk,
  ChatCard,
  ChatDone,
  ChatMessage,
  ChatPart,
  Occasion,
  State,
} from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import type { Place } from '../planning/weather-request.ts';
import type { AssistantAction } from './actions/action.ts';
import type { Conversation } from './conversation/stored-conversation.ts';

const F = (t: number, o: Intl.DateTimeFormatOptions) =>
  getLocalDate(t).toLocaleDateString('en-GB', o).replace(',', '');

export const formatLongDate = (t: number) =>
    F(t, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
  formatShortDate = (t: number) => F(t, { weekday: 'short', day: 'numeric', month: 'short' }),
  formatWeekday = (t: number) => F(t, { weekday: 'short' });

export interface Turn {
  r: AppContext;
  step: (text: string) => void;
  card: (chatCard: ChatCard) => void;
  done: (d: Omit<ChatDone, 'at'>) => void;
  ask: (a: ChatAsk, action: AssistantAction) => void;
  about?: string;
  page?: string;
  message: string;
  spoken?: boolean;
  conversation: Conversation;
  changed: (message: ChatMessage) => void;
  put: (part: Exclude<ChatPart, { type: 'text' }>) => void;
  stopListening: () => void;
  found: Map<string, Place>;
  deleted: number;
}

export const getCurrentState = (turn: Turn): State => turn.r.store.getState('owner');
export type Kit = (turn: Turn) => ToolSet;

export const createTool = <S extends z.ZodType>(
  turn: Turn,
  description: string,
  inputSchema: S,
  fn: (i: z.output<S>) => unknown,
): Tool =>
  tool({
    description,
    inputSchema: inputSchema as z.ZodType,
    execute: async (i: unknown) => {
      try {
        return await fn(i as z.output<S>);
      } catch (error) {
        if (error instanceof AppError) {
          return { error: error.message };
        }

        turn.r.log.error({ err: (error as Error).name }, 'chat tool');
        return { error: 'That didn’t work.' };
      }
    },
  }) as Tool;

export const optional = <T extends z.ZodType>(x: T) => x.nullish(),
  optionalText = (n: number) => z.string().max(n),
  style = z.enum(OCCASIONS as [Occasion, ...Occasion[]]);

export const day = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .describe('YYYY-MM-DD'),
  hour = z
    .string()
    .regex(/^\d{1,2}:\d{2}$/)
    .describe('HH:MM');

export const parseTime = (d: string, text = '08:00') => {
  const [y, m, n] = d.split('-').map(Number);
  const [h, i] = text.split(':').map(Number);
  const time = createLocalTime(y, m - 1, n, h, i);
  return getLocalDate(time).getMonth() === m - 1 && h < 24 && i < 60 ? time : NaN;
};

export const getUsableItems = (t: number, now: number, what: string) => {
  if (!Number.isFinite(t)) {
    throw new AppError(400, 'invalid', `${what} is not a date.`);
  }
  if (t < now - 400 * DAY || t > now + 800 * DAY) {
    throw new AppError(400, 'invalid', `${what} is too far away.`);
  }

  return t;
};

export const getMessageText = (chatMessage: ChatMessage) =>
  chatMessage.parts
    .flatMap(part => (part.type === 'text' ? [part.text] : []))
    .join('\n')
    .trim();
