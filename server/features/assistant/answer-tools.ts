// Answering in words what could also be tapped: "the black one", "undo that". For somebody who speaks and does not look at the screen, and for whoever would rather type it.
import { z } from 'zod';
import { findItems } from '../../../domain/clothes/find-items.ts';
import { AppError } from '../../../domain/fail.ts';
import type { ChatAsk, ChatMessage } from '../../../domain/types.ts';
import { needsCertainty } from './actions/choose-garment.ts';
import { answerChoice, undoAnswer } from './conversation/card-answers.ts';
import {
  createTool,
  getCurrentState,
  type Kit,
  optional,
  optionalText,
  type Turn,
} from './turn.ts';

const getParts = (messages: ChatMessage[]) => messages.flatMap(message => message.parts);

/** The question that was asked last and still waits for its answer. */
export function findOpenAsk(messages: ChatMessage[]): ChatAsk | undefined {
  const part = getParts(messages.slice(-8)).findLast(
    one => one.type === 'data-ask' && one.data.state === 'open',
  );
  return part?.type === 'data-ask' ? part.data : undefined;
}
/** The first garment of a question that is not chosen yet. */
export const getOpenGroup = (ask: ChatAsk) => ask.groups.findIndex(group => !group.chosen);

const ORDINALS = [
  /\b(first|1st)\b/i,
  /\b(second|2nd)\b/i,
  /\b(third|3rd)\b/i,
  /\b(fourth|4th)\b/i,
  /\b(fifth|5th)\b/i,
  /\b(sixth|6th)\b/i,
];
const YES = /^(yes|yeah|yep|yup|sure|right|correct|exactly|ok|okay|that one|this one|do it)\b/i;

/** Whether these words of the person mean this one of the garments they were given to choose from, without trusting a model. */
function isSaid(turn: Turn, ids: string[], chosen: string): boolean {
  const words = turn.message.trim();
  if (ids.length === 1 && YES.test(words)) {
    return true;
  }
  const { items } = getCurrentState(turn);
  const { sure, hits } = findItems(
    words,
    items.filter(item => ids.includes(item.id)),
  );
  if (sure) {
    return hits[0].item.id === chosen;
  }
  const place = /\blast\b/i.test(words)
    ? ids.length - 1
    : ORDINALS.findIndex(ordinal => ordinal.test(words));
  return place >= 0 && ids[place] === chosen;
}

const whichOneTool = (turn: Turn) =>
  createTool(
    turn,
    'Answers "Which one?" when the person says in words which of the garments they meant, instead of tapping its picture. The garments that wait are in the context. Then what was asked for is done.',
    z.object({
      garment: optional(optionalText(60)).describe(
        'Id of the garment they mean. Null: none of them',
      ),
    }),
    ({ garment }) => {
      const { conversation } = turn;
      const ask = findOpenAsk(conversation.messages);
      const action = ask && conversation.asks?.[ask.id];
      if (!ask || !action) {
        throw new AppError(409, 'done', 'No question is open.');
      }
      const group = getOpenGroup(ask);
      const { ids } = ask.groups[group];
      if (garment && needsCertainty(action) && !isSaid(turn, ids, garment)) {
        return { not_done: 'It is not certain which one they mean. Ask once more, by name.' };
      }
      if (garment && action.do === 'delete') {
        if (turn.deleted) {
          throw new AppError(
            409,
            'one',
            'Something was deleted already. Ask again for the next one.',
          );
        }
        turn.deleted++;
      }
      const { message, outcome } = answerChoice(turn.r, conversation, {
        ask: ask.id,
        group,
        item: garment ?? undefined,
      });
      turn.changed(message);
      if (outcome) {
        turn.put(outcome);
      }
      if (!garment) {
        return { nothing_was_changed: true };
      }
      const next = ask.groups[getOpenGroup(ask)];
      return next && ask.state === 'open'
        ? { still_to_ask: `Which one is meant with "${next.words}"?`, garments: next.ids }
        : { done: ask.text, can_be_undone: true };
    },
  );

const undoTool = (turn: Turn) =>
  createTool(
    turn,
    'Takes back what was done in this conversation, when the person says so: "undo that", "no, not that one". Works for ten minutes.',
    z.object({
      done: optional(optionalText(80)).describe(
        'The id in brackets from the context. Null: what was done last',
      ),
    }),
    ({ done }) => {
      const { messages } = turn.conversation;
      const last = getParts(messages).findLast(
        part => part.type === 'data-done' && part.data.undo && !part.data.undone,
      );
      const id = done ?? (last?.type === 'data-done' ? last.data.id : undefined);
      if (!id) {
        throw new AppError(404, 'not_found', 'There is nothing to undo.');
      }
      turn.changed(undoAnswer(turn.r, turn.conversation, id));
      return { undone: true };
    },
  );

const endTool = (turn: Turn) =>
  createTool(
    turn,
    'Stops listening after this answer. Only when the message was spoken, and they say that they are done, or the words were plainly not meant for you, such as a television or people talking to each other. Then answer with one word.',
    z.object({}),
    () => {
      turn.stopListening();
      return { ok: true };
    },
  );

export const createAnswerTools: Kit = turn => ({
  answer_which_one: whichOneTool(turn),
  undo: undoTool(turn),
  stop_listening: endTool(turn),
});
