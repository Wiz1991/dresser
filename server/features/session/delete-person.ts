import { eq, or, sql } from 'drizzle-orm';
import { AppError } from '../../../domain/app-error.ts';
import type { AppContext } from '../../context.ts';
import { OWNER, runAsUser } from '../../current-user.ts';
import { users, verifications } from '../../database/schema/index.ts';
import { getUserFolder } from '../../storage/storage.ts';
import { rememberDeleted } from './deleted-marks.ts';
import { revokeAllOfGoogle } from './google.ts';

const DELETE_FILES = 'person.files';
const HOUR = 36e5;
const TRIES = 8;

export async function deletePerson(context: AppContext, userId: string) {
  if (userId === OWNER) {
    throw new AppError(400, 'owner', 'The owner of this server can’t be deleted.');
  }

  await runAsUser(userId, () => revokeAllOfGoogle(context));

  const { people, store } = context;
  const { tablets } = people;
  const sharedTablets = tablets.getHashes(userId);

  store.db.$client.transaction(() => {
    people.signOutEverywhere(userId);
    deleteRows(context, userId);
    deleteFilesLater(context, userId);
  })();

  tablets.reloadTablets(sharedTablets);
}

export function deleteEmptyPerson(context: AppContext, userId: string) {
  context.store.db.$client.transaction(() => {
    context.people.signOutEverywhere(userId);
    deleteRows(context, userId);
  })();
}

function deleteRows({ store: { db } }: AppContext, userId: string) {
  const user = db.select({ email: users.email }).from(users).where(eq(users.id, userId)).get();
  if (!user) {
    throw new AppError(404, 'not_found', 'This person no longer has an account here.');
  }

  const mentions = (text: string) =>
    sql`instr(${verifications.value}, ${JSON.stringify(text)}) > 0`;

  db.delete(verifications)
    .where(or(mentions(userId), mentions(user.email)))
    .run();

  db.delete(users).where(eq(users.id, userId)).run();
}

function deleteFilesLater({ jobs }: AppContext, userId: string) {
  runAsUser(OWNER, () => {
    jobs.add(DELETE_FILES, { userId });
    jobs.add(DELETE_FILES, { userId }, { at: Date.now() + HOUR });
  });
}

export function handleDeletedFiles({ jobs, media, people }: AppContext) {
  jobs.on(
    DELETE_FILES,
    async ({ userId }: { userId: string }) => {
      if (!people.isRegistered(userId)) {
        await rememberDeleted(media.files, userId);
        await media.files.removeFolder(getUserFolder(userId));
      }
    },
    { lane: 'tidy', tries: TRIES },
  );
}
