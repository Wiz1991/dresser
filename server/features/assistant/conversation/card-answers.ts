// What a button under an answer does: choosing one of the garments, and taking something back. The buttons and the assistant use the same.

import { AppError } from '../../../../domain/fail.ts';
import type { ChatMessage, ChatPart } from '../../../../domain/types.ts';
import type { AppContext } from '../../../context.ts';
import { completeAction } from '../actions.ts';
import { type Conversation, findCard } from './stored-conversation.ts';

const dealtWith = () => new AppError(409, 'done', 'That is dealt with already.');

interface Picked {
  ask: string;
  group: number;
  /** Left out: none of them. */
  item?: string;
}
interface PickResult {
  /** The message with the question, as it is now. */
  message: ChatMessage;
  /** What came of it, once every garment is chosen. Whoever calls puts it into a message. */
  outcome?: Exclude<ChatPart, { type: 'text' }>;
}

/** No model is asked again: what is to be done is known since the question. */
export function answerChoice(
  context: AppContext,
  conversation: Conversation,
  picked: Picked,
): PickResult {
  const { message, card } = findCard(conversation, 'data-ask', picked.ask);
  const action = conversation.asks?.[card.id];
  if (card.state !== 'open' || !action) {
    throw dealtWith();
  }
  if (!picked.item) {
    card.state = 'none';
    return { message };
  }
  const group = card.groups[picked.group];
  if (!group?.ids.includes(picked.item)) {
    throw new AppError(400, 'invalid', 'That was not one of them.');
  }
  context.store.getOrFail('item', picked.item);
  group.chosen = picked.item;
  const chosen = card.groups.flatMap(one => one.chosen || []);
  if (chosen.length < card.groups.length) {
    return { message };
  }
  card.state = 'done';
  return { message, outcome: completeAction(context, action, [...new Set(chosen)]) };
}

/** Gives the message it was done in, as it is now. */
export function undoAnswer(
  { store }: AppContext,
  conversation: Conversation,
  doneId: string,
): ChatMessage {
  const { message, card } = findCard(conversation, 'data-done', doneId);
  if (!card.undo || card.undone) {
    throw dealtWith();
  }
  store.undo(card.undo);
  card.undone = true;
  return message;
}
