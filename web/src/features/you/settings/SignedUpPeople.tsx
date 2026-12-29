import { useState } from 'react';
import { Sheet } from '../../../components/ui/Sheet.tsx';
import { api } from '../../../lib/api.ts';
import { useApp } from '../../../lib/store.tsx';
import { SettingButton } from './SettingControls.tsx';
import { SettingRow, SettingRows } from './SettingRow.tsx';
import { useFetched } from './use-fetched.ts';

interface SignedUpPerson {
  id: string;
  name: string;
  email: string;
}

interface SignedUpPeopleProps {
  round: number;
  onChange: () => void;
}

export function SignedUpPeople({ round, onChange }: SignedUpPeopleProps) {
  const [chosen, setChosen] = useState<SignedUpPerson | null>(null);
  const people = useFetched<SignedUpPerson[]>('/api/people/signed-up', round);
  if (!people?.length) {
    return null;
  }

  const close = () => {
    setChosen(null);
    onChange();
  };

  return (
    <section className="grid gap-2">
      <h3 className="text-base font-medium">Signed up</h3>
      <SettingRows>
        {people.map(person => (
          <SettingRow
            key={person.id}
            title={person.name}
            note={person.email !== person.name && person.email}
          >
            <SettingButton label={`Remove ${person.name}`} onClick={() => setChosen(person)}>
              Remove
            </SettingButton>
          </SettingRow>
        ))}
      </SettingRows>
      {chosen && <RemoveSheet person={chosen} close={close} />}
    </section>
  );
}

function RemoveSheet({ person, close }: { person: SignedUpPerson; close: () => void }) {
  const { showToast } = useApp();

  const remove = async () => {
    await api('DELETE', `/api/people/${person.id}`);
    showToast('Removed');
    return true;
  };

  return (
    <Sheet
      title={`Remove ${person.name}?`}
      close={close}
      onDo={remove}
      action="Remove"
      isDestructive
    >
      <p className="text-sm">
        They can no longer open Komoda. What they have here stays until you delete it under Removed
        people. After that they could sign up again.
      </p>
    </Sheet>
  );
}
