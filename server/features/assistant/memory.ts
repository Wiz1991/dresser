import { and, eq, like } from 'drizzle-orm';
import { AppError } from '../../../domain/app-error.ts';
import type { AppContext } from '../../context.ts';
import { getCurrentUserId } from '../../current-user.ts';
import { values } from '../../database/schema/index.ts';
import { createId } from '../../database/store/id.ts';

interface Memory {
  id: string;
  text: string;
  at: number;
}

const PREFIX = 'memory:';
const getKey = (memoryId: string) => PREFIX + memoryId;
export const MOST_MEMORIES = 40;
export const LONGEST_MEMORY = 160;

const toPlainText = (text: string) => text.replace(/\s+/g, ' ').trim();

export function listMemories(context: AppContext): Memory[] {
  return context.store.db
    .select({ value: values.value })
    .from(values)
    .where(and(eq(values.userId, getCurrentUserId()), like(values.key, `${PREFIX}%`)))
    .all()
    .map(row => JSON.parse(row.value) as Memory)
    .sort((one, other) => one.at - other.at);
}

export function restoreMemories(context: AppContext, memories: Memory[]) {
  for (const memory of listMemories(context)) {
    context.store.setValue(getKey(memory.id), null);
  }

  for (const memory of memories) {
    context.store.setValue(getKey(memory.id), memory);
  }
}

export function addMemory(context: AppContext, text: string, replaces?: string) {
  const sentence = toPlainText(text).slice(0, LONGEST_MEMORY);
  if (!sentence) {
    throw new AppError(400, 'invalid', 'There is nothing to remember.');
  }

  const others = listMemories(context).filter(memory => memory.id !== replaces);
  const isKnown = others.some(memory => memory.text.toLowerCase() === sentence.toLowerCase());
  if (isKnown) {
    throw new AppError(409, 'known', 'Already remembered.');
  }
  if (others.length >= MOST_MEMORIES) {
    throw new AppError(409, 'full', 'The assistant’s memory is full. Delete something first.');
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
    throw new AppError(404, 'not_found', 'The assistant no longer remembers this.');
  }

  const change = context.store.change(
    () => context.store.setValue(getKey(memoryId), null),
    'Forgotten',
  );

  return { memory, change };
}
