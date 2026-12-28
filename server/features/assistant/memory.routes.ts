// What the assistant remembers, for the page that lists it. New things are only remembered in the conversation.
import type { FeatureModule } from '../../context.ts';
import { deleteMemory, listMemories } from './memory.ts';

export const memoryRoutes: FeatureModule = context => {
  context.app.get('/api/memory', async () => ({ data: listMemories(context) }));
  context.app.delete('/api/memory/:id', async request => {
    const { id } = request.params as { id: string };
    return deleteMemory(context, id).change;
  });
};
