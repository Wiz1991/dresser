import { useState } from 'react';
import { Button } from '../../../components/ui/button.tsx';
import { Field } from '../../../components/ui/field.tsx';
import { Icon } from '../../../components/ui/Icon.tsx';
import { Input } from '../../../components/ui/input.tsx';
import { Sheet } from '../../../components/ui/Sheet.tsx';
import { api } from '../../../lib/api.ts';
import { startSignOut } from '../../../lib/signed-in-person.ts';
import { useApp } from '../../../lib/store.tsx';
import { PasswordField } from './PasswordField.tsx';
import { SettingButton } from './SettingControls.tsx';
import { SettingRow, SettingRows } from './SettingRow.tsx';
import { SheetNote } from './SheetParts.tsx';
import { useFetched } from './use-fetched.ts';

const CONFIRM = 'delete';
const isConfirmed = (text: string) => text.trim().toLowerCase() === CONFIRM;

interface ConfirmFieldProps {
  value: string;
  onChange: (value: string) => void;
}

const ConfirmField = ({ value, onChange }: ConfirmFieldProps) => (
  <Field label={`Type "${CONFIRM}"`}>
    <Input
      className="h-11"
      value={value}
      onChange={event => onChange(event.target.value)}
      autoComplete="off"
      autoCapitalize="none"
      required
    />
  </Field>
);

const CopiesNote = () => (
  <SheetNote>Backups on the server keep a copy until they are replaced.</SheetNote>
);

export function DeleteAccountRow() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <SettingRow title="Delete account" note="With your clothes and pictures">
        <SettingButton label="Delete account" onClick={() => setIsOpen(true)}>
          Delete
        </SettingButton>
      </SettingRow>
      {isOpen && <DeleteAccountSheet close={() => setIsOpen(false)} />}
    </>
  );
}

function DeleteAccountSheet({ close }: { close: () => void }) {
  const { state } = useApp();
  const [text, setText] = useState('');
  const hasPassword = state.me?.way === 'password';

  const deleteAccount = async () => {
    await api('DELETE', '/api/account', {
      confirm: CONFIRM,
      ...(hasPassword && { password: text }),
    });

    startSignOut();
    location.hash = '#today';
    dispatchEvent(new Event('dresser:signed-out'));
  };

  return (
    <Sheet
      title="Delete account?"
      close={close}
      onDo={deleteAccount}
      action="Delete"
      isDestructive
      isBlocked={!hasPassword && !isConfirmed(text)}
    >
      <p className="text-sm">
        Everything you have in Komoda is deleted: clothes, pictures, outfits, trips and chats. This
        cannot be undone.
      </p>
      <SettingRows>
        <SettingRow title="Keep a copy">
          <Button variant="outline" size="sm" href="/api/export" download>
            <Icon name="download" />
            Download
          </Button>
        </SettingRow>
      </SettingRows>
      {hasPassword ? (
        <PasswordField label="Password" value={text} onChange={setText} />
      ) : (
        <ConfirmField value={text} onChange={setText} />
      )}
      <CopiesNote />
    </Sheet>
  );
}

interface RemovedPerson {
  id: string;
  name: string;
  email: string;
}

export function RemovedPeople({ round = 0 }: { round?: number }) {
  const [deletedCount, setDeletedCount] = useState(0);
  const [chosen, setChosen] = useState<RemovedPerson | null>(null);
  const people = useFetched<RemovedPerson[]>('/api/people/removed', round + deletedCount);

  if (!people?.length) {
    return null;
  }

  const close = () => {
    setChosen(null);
    setDeletedCount(count => count + 1);
  };

  return (
    <section className="grid gap-2">
      <h3 className="text-base font-medium">Removed people</h3>
      <SettingRows>
        {people.map(person => (
          <SettingRow
            key={person.id}
            title={person.name}
            note={person.email !== person.name && person.email}
          >
            <SettingButton
              label={`Delete the data of ${person.name}`}
              onClick={() => setChosen(person)}
            >
              Delete data
            </SettingButton>
          </SettingRow>
        ))}
      </SettingRows>
      {chosen && <DeleteDataSheet person={chosen} close={close} />}
    </section>
  );
}

function DeleteDataSheet({ person, close }: { person: RemovedPerson; close: () => void }) {
  const { showToast } = useApp();
  const [text, setText] = useState('');

  const deleteData = async () => {
    await api('DELETE', `/api/people/${person.id}/data`);
    showToast('Deleted');
    return true;
  };

  return (
    <Sheet
      title={`Delete the data of ${person.name}?`}
      close={close}
      onDo={deleteData}
      action="Delete"
      isDestructive
      isBlocked={!isConfirmed(text)}
    >
      <p className="text-sm">
        Their clothes, pictures and everything else they had here are deleted. This cannot be
        undone.
      </p>
      <ConfirmField value={text} onChange={setText} />
      <CopiesNote />
    </Sheet>
  );
}
