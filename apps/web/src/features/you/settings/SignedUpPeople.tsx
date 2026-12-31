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
  plan?: 'free' | 'paid';
}

interface SignedUpPeopleProps {
  round: number;
  onChange: () => void;
}

const PLAN_NAMES = { free: 'Free plan', paid: 'Paid plan' };

const describePerson = ({ name, email, plan }: SignedUpPerson) =>
  [email !== name && email, plan && PLAN_NAMES[plan]].filter(Boolean).join(', ');

export function SignedUpPeople({ round, onChange }: SignedUpPeopleProps) {
  const { submitChange } = useApp();
  const [chosen, setChosen] = useState<SignedUpPerson | null>(null);
  const people = useFetched<SignedUpPerson[]>('/api/people/signed-up', round);
  if (!people?.length) {
    return null;
  }

  const changePlan = async ({ id, plan }: SignedUpPerson) => {
    const other = plan === 'paid' ? 'free' : 'paid';
    await submitChange('PUT', `/api/people/${id}/plan`, { plan: other }, 'Plan changed');
    onChange();
  };

  const close = () => {
    setChosen(null);
    onChange();
  };

  return (
    <section className="grid gap-2">
      <h3 className="text-base font-medium">Signed up</h3>
      <SettingRows>
        {people.map(person => (
          <SettingRow key={person.id} title={person.name} note={describePerson(person)}>
            {person.plan && (
              <SettingButton
                label={`Make ${person.name} ${person.plan === 'paid' ? 'free' : 'paid'}`}
                onClick={() => changePlan(person)}
              >
                {person.plan === 'paid' ? 'Make free' : 'Make paid'}
              </SettingButton>
            )}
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
        They can’t open Komoda any more. Their wardrobe is kept under Removed people until you
        delete it. After that, they can sign up again.
      </p>
    </Sheet>
  );
}
