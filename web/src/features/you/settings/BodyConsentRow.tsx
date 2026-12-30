import { useState } from 'react';
import { Sheet } from '../../../components/ui/Sheet.tsx';
import { useApp } from '../../../lib/store.tsx';
import { CopiesNote } from './DeleteAccount.tsx';
import { SettingButton } from './SettingControls.tsx';
import { SettingRow } from './SettingRow.tsx';

export function BodyConsentRow() {
  const { state, submitChange } = useApp();
  const [isOpen, setIsOpen] = useState(false);

  if (state.me?.bodyConsent !== 'given') {
    return null;
  }

  const takeBack = async () => {
    if (await submitChange('DELETE', '/api/consent/body', undefined, 'Deleted')) {
      setIsOpen(false);
    }
  };

  return (
    <>
      <SettingRow
        title="Photos and colours"
        note="You let Komoda keep photos of you and your skin, hair and eye colour"
      >
        <SettingButton label="Withdraw and delete" onClick={() => setIsOpen(true)}>
          Withdraw
        </SettingButton>
      </SettingRow>
      {isOpen && (
        <Sheet
          title="Delete your photos and colours?"
          close={() => setIsOpen(false)}
          onDo={takeBack}
          action="Delete"
          isDestructive
        >
          <p className="text-sm">
            Deletes the photos of you, everything you tried on, your skin, hair and eye colour, and
            the style advice made with them. This can’t be undone.
          </p>
          <CopiesNote />
        </Sheet>
      )}
    </>
  );
}
