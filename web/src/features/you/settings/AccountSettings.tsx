import { useState } from 'react';
import { LegalLinks } from '../../../components/LegalLinks.tsx';
import { Field } from '../../../components/ui/field.tsx';
import { Icon } from '../../../components/ui/Icon.tsx';
import { Input } from '../../../components/ui/input.tsx';
import { Sheet } from '../../../components/ui/Sheet.tsx';
import { api } from '../../../lib/api.ts';
import { useInstallButton } from '../../../lib/install.tsx';
import { countUnsent, sendOutbox } from '../../../lib/offline/outbox.ts';
import { disablePush } from '../../../lib/push.ts';
import { clearStoredData } from '../../../lib/pwa.tsx';
import { startSignOut } from '../../../lib/signed-in-person.ts';
import { useApp } from '../../../lib/store.tsx';
import { formatCount } from '../../../lib/words.ts';
import { WeatherCredit } from '../../weather/WeatherCredit.tsx';
import { BodyConsentRow } from './BodyConsentRow.tsx';
import { DeleteAccountRow, RemovedPeople } from './DeleteAccount.tsx';
import { PasswordField } from './PasswordField.tsx';
import { SettingButton, SettingSwitch } from './SettingControls.tsx';
import { SettingRow, SettingRows } from './SettingRow.tsx';
import { SheetNote } from './SheetParts.tsx';
import { SignedUpPeople } from './SignedUpPeople.tsx';
import type { ServerInfo } from './setting-types.ts';
import { useFetched } from './use-fetched.ts';
import { useSaveSettings } from './use-save-settings.ts';

function PasswordRow() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <SettingRow title="Password">
        <SettingButton label="Change password" onClick={() => setIsOpen(true)}>
          Change
        </SettingButton>
      </SettingRow>
      {isOpen && <OwnPasswordSheet close={() => setIsOpen(false)} />}
    </>
  );
}

function OwnPasswordSheet({ close }: { close: () => void }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const { showToast } = useApp();

  const save = async () => {
    await api('POST', '/api/password', { current, password });
    showToast('Password changed');
    return true;
  };

  return (
    <Sheet title="Change password" close={close} onDo={save}>
      <PasswordField label="Current password" value={current} onChange={setCurrent} />
      <PasswordField label="New password" value={password} onChange={setPassword} isNew />
    </Sheet>
  );
}

interface PersonPasswordSheetProps {
  person: { id: string; name: string };
  close: () => void;
}

function PersonPasswordSheet({ person, close }: PersonPasswordSheetProps) {
  const [password, setPassword] = useState('');
  const { showToast } = useApp();

  const save = async () => {
    await api('POST', `/api/people/${person.id}/password`, { password });
    showToast('Password changed');
    return true;
  };

  return (
    <Sheet title={`New password for ${person.name}`} close={close} onDo={save}>
      <PasswordField label="New password" value={password} onChange={setPassword} isNew />
    </Sheet>
  );
}

interface Person {
  id: string;
  name: string;
  signInName: string;
  isOwner: boolean;
}

type Way = 'password' | 'none';
type OpenSheet = { kind: 'add' } | { kind: 'password' | 'remove'; person: Person };

interface PeopleSettingsProps {
  way: Way;
  round: number;
  onChange: () => void;
}

function PeopleSettings({ way, round, onChange }: PeopleSettingsProps) {
  const { state } = useApp();
  const [sheet, setSheet] = useState<OpenSheet | null>(null);
  const people = useFetched<Person[]>('/api/people', round);

  const close = () => {
    setSheet(null);
    onChange();
  };

  return (
    <section className="grid gap-2">
      <h3 className="text-base font-medium">People</h3>
      <SettingRows>
        {people?.map(person => (
          <PersonRow
            key={person.id}
            person={person}
            isMe={person.id === state.who}
            way={way}
            onOpen={setSheet}
          />
        ))}
        <SettingRow title="Add person" note="With a wardrobe of their own">
          <SettingButton label="Add person" onClick={() => setSheet({ kind: 'add' })}>
            Add
          </SettingButton>
        </SettingRow>
      </SettingRows>
      {sheet?.kind === 'add' && <AddPersonSheet way={way} close={close} />}
      {sheet?.kind === 'password' && <PersonPasswordSheet person={sheet.person} close={close} />}
      {sheet?.kind === 'remove' && <RemovePersonSheet person={sheet.person} close={close} />}
    </section>
  );
}

interface PersonRowProps {
  person: Person;
  isMe: boolean;
  way: Way;
  onOpen: (sheet: OpenSheet) => void;
}

function PersonRow({ person, isMe, way, onOpen }: PersonRowProps) {
  const { name, signInName, isOwner } = person;
  const isOtherName = way === 'password' && signInName !== name;

  return (
    <SettingRow
      title={isMe ? `${name} (you)` : name}
      note={isOtherName && `Signs in as ${signInName}`}
    >
      {way === 'password' && !isMe && (
        <SettingButton
          label={`New password for ${name}`}
          onClick={() => onOpen({ kind: 'password', person })}
        >
          Password
        </SettingButton>
      )}
      {!isMe && !isOwner && (
        <SettingButton label={`Remove ${name}`} onClick={() => onOpen({ kind: 'remove', person })}>
          Remove
        </SettingButton>
      )}
    </SettingRow>
  );
}

function AddPersonSheet({ way, close }: { way: Way; close: () => void }) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const { showToast } = useApp();
  const hasPassword = way === 'password';

  const add = async () => {
    await api('POST', '/api/people', { name, ...(hasPassword && { password }) });
    showToast('Added');
    return true;
  };

  return (
    <Sheet title="Add person" close={close} onDo={add} action="Add">
      <Field label="Name">
        <Input
          className="h-11"
          value={name}
          onChange={event => setName(event.target.value)}
          autoComplete="off"
          maxLength={60}
          required
        />
      </Field>
      {hasPassword && (
        <>
          <PasswordField label="Password" value={password} onChange={setPassword} isNew />
          <SheetNote>They can change it in You, Account.</SheetNote>
        </>
      )}
    </Sheet>
  );
}

function RemovePersonSheet({ person, close }: { person: Person; close: () => void }) {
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
        delete it. If you add {person.signInName} again, they get it back.
      </p>
    </Sheet>
  );
}

export function AccountSettings({ server }: { server: ServerInfo | null }) {
  const { state, showToast } = useApp();

  const [unsentCount, setUnsentCount] = useState(0);
  const [round, setRound] = useState(0);

  const askOrSignOut = async () => {
    await sendOutbox(() => {});
    const unsent = countUnsent();

    if (unsent) {
      setUnsentCount(unsent);
    } else {
      await signOut();
    }
  };

  const signOut = async () => {
    const stay = startSignOut();

    try {
      await disablePush().catch(() => {});
      await api('POST', '/api/logout');
      location.hash = '#today';
      dispatchEvent(new Event('dresser:signed-out'));
    } catch (error) {
      stay();
      await clearStoredData();
      showToast((error as Error).message, { bad: true });
    }
  };

  const { way, name, email, admin, legal, hasPassword } = state.me ?? {};
  const isOpen = way === 'none';
  const managesPeople = isOpen || admin;
  const leaveWord = isOpen ? 'Switch person' : 'Sign out';
  const title = email || (isOpen ? state.settings.name : '') || name || 'Signed in';

  return (
    <div className="grid gap-8">
      <SettingRows>
        <SettingRow title={title} note={server && `Version ${server.version}`}>
          <SettingButton onClick={askOrSignOut}>
            <Icon name="out" />
            {leaveWord}
          </SettingButton>
        </SettingRow>
        {(way === 'password' || hasPassword) && <PasswordRow />}
        <InstallRow />
        <BodyConsentRow />
        <ShareUsageRow />
        {!admin && <DeleteAccountRow />}
      </SettingRows>
      {way && managesPeople && (
        <PeopleSettings way={way} round={round} onChange={() => setRound(count => count + 1)} />
      )}
      {!way && managesPeople && (
        <SignedUpPeople round={round} onChange={() => setRound(count => count + 1)} />
      )}
      {managesPeople && <RemovedPeople round={round} />}
      {legal && <LegalLinks legal={legal} />}
      {server && <WeatherCredit source={server.weather} />}
      {unsentCount > 0 && (
        <Sheet
          title={`${formatCount(unsentCount, 'change')} not sent`}
          close={() => setUnsentCount(0)}
          onDo={signOut}
          action={leaveWord}
          isDestructive
        >
          <p className="text-sm">
            Some changes on this device haven’t reached the server. If you leave now, they are lost.
          </p>
        </Sheet>
      )}
    </div>
  );
}

function ShareUsageRow() {
  const { state } = useApp();
  const save = useSaveSettings();

  if (!state.me?.isCounted) {
    return null;
  }

  return (
    <SettingRow title="Share usage" note="Screens and actions, never your clothes or photos">
      <SettingSwitch
        label="Share usage"
        isOn={state.settings.shareUsage}
        onChange={isOn => save({ shareUsage: isOn })}
      />
    </SettingRow>
  );
}

function InstallRow() {
  const { how, press, sheet } = useInstallButton();
  if (!how) {
    return null;
  }

  const needsHttps = how === 'https';

  return (
    <>
      <SettingRow title="Install app" note={needsHttps && 'The server needs HTTPS'}>
        {!needsHttps && (
          <SettingButton label="Install app" onClick={press}>
            Install
          </SettingButton>
        )}
      </SettingRow>
      {sheet}
    </>
  );
}
