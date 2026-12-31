import { useState } from 'react';
import { LegalLinks } from '../../../components/LegalLinks.tsx';
import { Icon } from '../../../components/ui/Icon.tsx';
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
import { SignedUpPeople } from './SignedUpPeople.tsx';
import type { ServerInfo } from './setting-types.ts';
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

  const { name, email, admin, legal, hasPassword } = state.me ?? {};

  return (
    <div className="grid gap-8">
      <SettingRows>
        <SettingRow
          title={email || name || 'Signed in'}
          note={server && `Version ${server.version}`}
        >
          <SettingButton onClick={askOrSignOut}>
            <Icon name="out" />
            Sign out
          </SettingButton>
        </SettingRow>
        {hasPassword && <PasswordRow />}
        <InstallRow />
        <BodyConsentRow />
        <ShareUsageRow />
        {!admin && <DeleteAccountRow />}
      </SettingRows>
      {admin && <SignedUpPeople round={round} onChange={() => setRound(count => count + 1)} />}
      {admin && <RemovedPeople round={round} />}
      {legal && <LegalLinks legal={legal} />}
      {server && <WeatherCredit source={server.weather} />}
      {unsentCount > 0 && (
        <Sheet
          title={`${formatCount(unsentCount, 'change')} not sent`}
          close={() => setUnsentCount(0)}
          onDo={signOut}
          action="Sign out"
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
