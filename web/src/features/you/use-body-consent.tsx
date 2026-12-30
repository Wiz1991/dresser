import { useState } from 'react';
import { PageLink } from '../../components/LegalLinks.tsx';
import { Sheet } from '../../components/ui/Sheet.tsx';
import { useApp } from '../../lib/store.tsx';

interface BodyConsentSheetProps {
  privacy?: string;
  onYes: () => void;
  close: () => void;
}

const BodyConsentSheet = ({ privacy, onYes, close }: BodyConsentSheetProps) => (
  <Sheet title="Keep your photos and colours?" close={close} onDo={onYes} action="Yes, keep them">
    <div className="grid gap-2 text-sm">
      <p>
        Komoda would like to keep photos of you and your skin, hair and eye colour. It uses them to
        show clothes on you and to find colours that suit you.
      </p>
      <p>
        Skin colour can say something about your ethnic origin, so Komoda keeps this only if you
        agree. You can withdraw your consent in You, Account.
      </p>
      {privacy && (
        <p className="text-[13px] text-muted-foreground">
          <PageLink href={privacy}>Privacy policy</PageLink>
        </p>
      )}
    </div>
  </Sheet>
);

export function useBodyConsent() {
  const { state, submitChange } = useApp();
  const [question, setQuestion] = useState<{ goOn: () => unknown } | null>(null);
  const close = () => setQuestion(null);

  const confirm = async () => {
    if (await submitChange('POST', '/api/consent/body')) {
      close();
      question?.goOn();
    }
  };

  const askFirst = (goOn: () => unknown) => {
    if (state.me?.bodyConsent === 'needed') {
      setQuestion({ goOn });
    } else {
      goOn();
    }
  };

  return {
    askFirst,
    sheet: question && (
      <BodyConsentSheet privacy={state.me?.legal?.privacy} onYes={confirm} close={close} />
    ),
  };
}
