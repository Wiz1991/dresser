import { eq } from 'drizzle-orm';
import { AppError } from '../../../domain/app-error.ts';
import type { Look } from '../../../domain/types.ts';
import type { AppContext } from '../../context.ts';
import { getCurrentUserId } from '../../current-user.ts';
import { undo } from '../../database/schema/index.ts';
import type { Store } from '../../database/store/store.ts';
import { getSignUp } from './sign-up.ts';

const CONSENT = 'consent:body';
const COLOURS = ['skin', 'hair', 'eyes', 'bald'] as const;
const READ_BY = ['advice', 'photos:read'];

export function getBodyConsent(store: Store): 'needed' | 'given' | undefined {
  if (!getSignUp(store.db, getCurrentUserId())) {
    return undefined;
  }

  return store.getValue(CONSENT) ? 'given' : 'needed';
}

export const hasColours = (look: { [Part in keyof Look]?: unknown } = {}) =>
  COLOURS.some(part => look[part] !== undefined && look[part] !== null);

export function requireBodyConsent(store: Store) {
  if (getBodyConsent(store) === 'needed') {
    throw new AppError(
      403,
      'needs_consent',
      'Komoda needs your yes first, to keep photos of you and your skin, hair and eye colour.',
    );
  }
}

export function addBodyConsentRoutes({ app, store }: AppContext) {
  app.post('/api/consent/body', async () =>
    store.change(() => store.setValue(CONSENT, { at: Date.now() })),
  );

  app.delete('/api/consent/body', async () =>
    store.change(() => {
      store.setValue(CONSENT, null);
      deleteBodyData(store);
    }),
  );
}

function deleteBodyData(store: Store) {
  store.db.delete(undo).where(eq(undo.userId, getCurrentUserId())).run();

  for (const kind of ['bodyphoto', 'tryon'] as const) {
    for (const { id } of store.getAll(kind)) {
      store.delete(kind, id);
    }
  }

  for (const key of READ_BY) {
    store.setValue(key, null);
  }

  const { look } = store.getSettings();
  const { skin: _skin, hair: _hair, eyes: _eyes, bald: _bald, ...rest } = look;
  const { build: _build, ...withoutBuild } = rest;
  store.setSettings({ look: look.src?.build === 'photo' ? withoutBuild : rest });
}
