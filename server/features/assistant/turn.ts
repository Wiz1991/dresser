// What everything around the assistant shares: one answer in the making, small words, and the shape of its tools.
import { type Tool, type ToolSet, tool } from 'ai';
import { z } from 'zod';
import { OCCASIONS } from '../../../domain/clothes/occasions.ts';
import { AppError } from '../../../domain/fail.ts';
import { DAY } from '../../../domain/time.ts';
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
import { type Place } from '../planning/open-meteo.ts';
import type { AssistantAction } from './actions/action.ts';
import type { Conversation } from './conversation/stored-conversation.ts';

const F = (t: number, o: Intl.DateTimeFormatOptions) =>
  new Date(t).toLocaleDateString('en-GB', o).replace(',', '');
export const formatLongDate = (t: number) =>
    F(t, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
  formatShortDate = (t: number) => F(t, { weekday: 'short', day: 'numeric', month: 'short' }),
  formatWeekday = (t: number) => F(t, { weekday: 'short' });
export interface Turn {
  r: AppContext /** what is being done right now, for the screen */;
  step: (text: string) => void;
  card: (chatCard: ChatCard) => void;
  done: (
    d: Omit<ChatDone, 'at'>,
  ) => void /** pictures to tap; the deed waits on the server until then */;
  ask: (a: ChatAsk, action: AssistantAction) => void;
  /** what the person writes about: a trip, an event or a garment */
  about?: string;
  /** the page that is open, one word */
  page?: string;
  /** the last message of the person, in their own words */
  message: string;
  /** they said it out loud, and hear the answer */
  spoken?: boolean;
  /** what was said before, with its open questions */
  conversation: Conversation;
  /** a message from before is different now */
  changed: (message: ChatMessage) => void;
  /** adds to the answer what a question from before led to */
  put: (part: Exclude<ChatPart, { type: 'text' }>) => void;
  stopListening: () => void;
  /** places looked up in this turn */
  found: Map<string, Place>;
  deleted: number;
}
export const getCurrentState = (turn: Turn): State => turn.r.store.getState('owner');
/** A set of tools for one part of the app. The assistant has all of them, see KITS in chat.ts. */
export type Kit = (turn: Turn) => ToolSet;
/** A tool that answers with facts or with what went wrong, in a few words the model can act on. Anything unexpected stays in the log, without what was said. */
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
        return { error: 'That did not work.' };
      }
    },
  }) as Tool;
/** Some services send null for everything that is not meant. */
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
  const x = new Date(y, m - 1, n, h, i);
  return x.getMonth() === m - 1 && h < 24 && i < 60 ? x.getTime() : NaN;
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
/** The words of a message, without its cards. */
export const getMessageText = (chatMessage: ChatMessage) =>
  chatMessage.parts
    .flatMap(part => (part.type === 'text' ? [part.text] : []))
    .join('\n')
    .trim();
