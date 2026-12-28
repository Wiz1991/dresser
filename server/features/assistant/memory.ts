// What the assistant keeps in mind about somebody: a few short sentences they said themselves, each of which they can see and delete.
// What the app has a place for goes there instead: sizes, home clothes, the name of a garment.
import { and, eq, like } from 'drizzle-orm';
import { AppError } from '../../../domain/fail.ts';
import type { AppContext } from '../../context.ts';
import { getCurrentUserId } from '../../current-user.ts';
import { values } from '../../database/schema/index.ts';
import { createId } from '../../database/store/id.ts';

interface Memory {
  id: string;
  text: string;
  at: number;
}

// one stored value for each sentence, so that Undo brings back or takes away that sentence and no other
const PREFIX = 'memory:';
const getKey = (memoryId: string) => PREFIX + memoryId;
export const MOST_MEMORIES = 40;
export const LONGEST_MEMORY = 160;

const plain = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Everything remembered, the oldest first. */
export function listMemories(context: AppContext): Memory[] {
  return context.store.db
    .select({ value: values.value })
    .from(values)
    .where(and(eq(values.userId, getCurrentUserId()), like(values.key, `${PREFIX}%`)))
    .all()
    .map(row => JSON.parse(row.value) as Memory)
    .sort((one, other) => one.at - other.at);
}

/** Puts back what a backup holds, in place of everything that is remembered now. */
export function restoreMemories(context: AppContext, memories: Memory[]) {
  for (const memory of listMemories(context)) {
    context.store.setValue(getKey(memory.id), null);
  }
  for (const memory of memories) {
    context.store.setValue(getKey(memory.id), memory);
  }
}

/** Keeps a sentence. `replaces` is the id of one that is no longer true. */
export function addMemory(context: AppContext, text: string, replaces?: string) {
  const sentence = plain(text).slice(0, LONGEST_MEMORY);
  if (!sentence) {
    throw new AppError(400, 'invalid', 'There is nothing to remember.');
  }
  const others = listMemories(context).filter(memory => memory.id !== replaces);
  const isKnown = others.some(memory => memory.text.toLowerCase() === sentence.toLowerCase());
  if (isKnown) {
    throw new AppError(409, 'known', 'That is remembered already.');
  }
  if (others.length >= MOST_MEMORIES) {
    throw new AppError(409, 'full', 'Nothing more can be remembered. Delete something first.');
  }
  const memory: Memory = { id: createId('m'), text: sentence, at: Date.now() };
  const change = context.store.change(() => {
    if (replaces) {
      context.store.setValue(getKey(replaces), null);
    }
    context.store.setValue(getKey(memory.id), memory);
  }, 'Remembered');
  return { memory, undo: change.undo };
}

export function deleteMemory(context: AppContext, memoryId: string) {
  const memory = listMemories(context).find(known => known.id === memoryId);
  if (!memory) {
    throw new AppError(404, 'not_found', 'That is not remembered.');
  }
  const change = context.store.change(
    () => context.store.setValue(getKey(memoryId), null),
    'Forgotten',
  );
  return { memory, change };
}
