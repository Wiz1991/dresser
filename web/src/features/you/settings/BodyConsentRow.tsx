import { useState } from 'react';
import { Sheet } from '../../../components/ui/Sheet.tsx';
import { useApp } from '../../../lib/store.tsx';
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
      <SettingRow title="How you look" note="You let Komoda keep photos of you and your colours">
        <SettingButton label="Take back and delete" onClick={() => setIsOpen(true)}>
          Take back
        </SettingButton>
      </SettingRow>
      {isOpen && (
        <Sheet
          title="Delete how you look?"
          close={() => setIsOpen(false)}
          onDo={takeBack}
          action="Delete"
          isDestructive
        >
          <p className="text-sm">
            Deletes the photos of you, everything you tried on, your skin, hair and eye colour, and
            the style advice made with them. This cannot be undone.
          </p>
        </Sheet>
      )}
    </>
  );
}
