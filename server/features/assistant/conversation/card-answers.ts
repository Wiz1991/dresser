import { AppError } from '../../../../domain/app-error.ts';
import type { ChatMessage, ChatPart } from '../../../../domain/types.ts';
import type { AppContext } from '../../../context.ts';
import { completeAction } from '../actions.ts';
import { type Conversation, findCard } from './stored-conversation.ts';

const createDealtWithError = () => new AppError(409, 'done', 'That is dealt with already.');

interface Picked {
  ask: string;
  group: number;
  item?: string;
}

interface PickResult {
  message: ChatMessage;
  outcome?: Exclude<ChatPart, { type: 'text' }>;
}

export function answerChoice(
  context: AppContext,
  conversation: Conversation,
  picked: Picked,
): PickResult {
  const { message, card } = findCard(conversation, 'data-ask', picked.ask);
  const action = conversation.asks?.[card.id];
  if (card.state !== 'open' || !action) {
    throw createDealtWithError();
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

export function undoAnswer(
  { store }: AppContext,
  conversation: Conversation,
  doneId: string,
): ChatMessage {
  const { message, card } = findCard(conversation, 'data-done', doneId);
  if (!card.undo || card.undone) {
    throw createDealtWithError();
  }

  store.undo(card.undo);
  card.undone = true;
  return message;
}
