import type { AppContext } from '../../context.ts';
import { OWNER } from '../../current-user.ts';
import { deletePerson } from './delete-person.ts';
import { getDeleted } from './deleted-marks.ts';

export async function deleteAgain(context: AppContext) {
  const { people, media, log } = context;

  for (const id of await getDeleted(media.files)) {
    if (id !== OWNER && people.isRegistered(id)) {
      await deletePerson(context, id);
      log.info({ user: id }, 'deleted again, an old copy of the database had this person');
    }
  }
}
