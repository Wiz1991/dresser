import { type ReactNode, useState } from 'react';
import { Sheet } from '../../components/ui/Sheet.tsx';
import { useApp } from '../../lib/store.tsx';
import { useBodyConsent } from './use-body-consent.tsx';
import { type PhotoServices, usePhotoServices } from './use-photo-services.ts';

interface PhotoConsentSheetProps {
  pictureUrl?: string;
  services: PhotoServices | null;
  onConfirm: () => void;
  close: () => void;
}

const PhotoConsentSheet = ({ pictureUrl, services, onConfirm, close }: PhotoConsentSheetProps) => (
  <Sheet title="Confirm" close={close} onDo={onConfirm} action="Confirm" isBlocked={!services}>
    <div className="flex items-start gap-4">
      {pictureUrl && (
        <img
          src={pictureUrl}
          alt=""
          className="h-32 w-24 shrink-0 bg-tile object-cover object-top"
          onError={event => {
            event.currentTarget.hidden = true;
          }}
        />
      )}
      <div className="grid gap-2 text-sm">
        <p>These are photos of me, and I am an adult</p>
        {services?.tryon && (
          <Note>Each try-on sends photos to {services.tryon}, an AI service</Note>
        )}
        {services?.read && (
          <Note>
            When you ask for your colours or style advice, they also go {nameReader(services)}
          </Note>
        )}
      </div>
    </div>
  </Sheet>
);

const Note = ({ children }: { children: ReactNode }) => (
  <p className="text-[13px] text-muted-foreground">{children}</p>
);

const nameReader = ({ read, tryon }: PhotoServices) =>
  read === tryon ? 'there' : `to ${read}, an AI service`;

interface Question {
  goOn: () => unknown;
  pictureUrl?: string;
}

export function usePhotoConsent() {
  const { state, submitChange } = useApp();
  const [question, setQuestion] = useState<Question | null>(null);
  const services = usePhotoServices(!!question);
  const consent = useBodyConsent();

  const close = () => {
    if (question?.pictureUrl) {
      URL.revokeObjectURL(question.pictureUrl);
    }

    setQuestion(null);
  };

  const confirm = async () => {
    if (await submitChange('PATCH', '/api/settings', { adultConfirmed: true })) {
      close();
      question?.goOn();
    }
  };

  const askAdult = (goOn: () => unknown, file?: Blob) => {
    if (state.settings.adultConfirmed) {
      goOn();
    } else {
      setQuestion({ goOn, pictureUrl: file && URL.createObjectURL(file) });
    }
  };

  const askFirst = (goOn: () => unknown, file?: Blob) =>
    consent.askFirst(() => askAdult(goOn, file));

  return {
    askFirst,
    sheet:
      consent.sheet ??
      (question && (
        <PhotoConsentSheet
          pictureUrl={question.pictureUrl}
          services={services}
          onConfirm={confirm}
          close={close}
        />
      )),
  };
}
