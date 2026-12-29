import { type ReactNode, useEffect, useRef } from 'react';
import type { State } from '../../../../domain/types.ts';
import { Logo } from '../../components/Logo.tsx';
import { PieceNames, Stage, StagePicture } from '../../components/stage/OutfitStage.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { Spinner } from '../../components/ui/Spinner.tsx';
import { useApp } from '../../lib/store.tsx';
import { suggestDraftName } from '../add/drafts/draft-words.ts';
import { FirstOutfit } from '../first-outfit/FirstOutfit.tsx';
import { canMakeOutfit, listFirstOutfit } from '../first-outfit/places.ts';
import { useFirstPieces } from '../first-outfit/use-first-pieces.ts';
import type { Welcome } from './use-welcome.ts';

interface FrameProps {
  welcome: Welcome;
  action?: string;
  children: ReactNode;
}

const Frame = ({ welcome, action, children }: FrameProps) => (
  <div className="mx-auto w-full max-w-5xl px-4 pt-5 pb-10">
    <div className="flex min-h-11 items-center justify-between gap-4">
      <Logo size={32} title="Komoda" />
      {action && (
        <Button
          variant="ghost"
          className="-mr-4 px-4"
          disabled={welcome.isBusy}
          onClick={() => welcome.leave()}
        >
          {action}
        </Button>
      )}
    </div>
    {children}
  </div>
);

function SavingPieces({ welcome }: { welcome: Welcome }) {
  const { drafts, ready } = useFirstPieces();
  const hasBegun = useRef(false);

  const save = async () => {
    for (const draft of ready) {
      const item = drafts.getItem(draft);
      const name = item.name || suggestDraftName(item);
      const isSaved = await drafts.accept(draft, { isQuiet: true, extra: { name } });
      if (!isSaved) {
        break;
      }
    }

    welcome.change({ isSaving: false });
  };

  useEffect(() => {
    if (!hasBegun.current) {
      hasBegun.current = true;
      save();
    }
  }, []);

  return (
    <div className="grid min-h-[60vh] place-content-center">
      <h1 className="sr-only">Your first outfit</h1>
      <Spinner label="Putting it together" />
    </div>
  );
}

const hasAnswers = ({ bodyPhotos, settings: { body, look } }: State) =>
  bodyPhotos.length > 0 || !!body.height || !!look.note;

function OutfitDone({ welcome }: { welcome: Welcome }) {
  const { state, submitChange } = useApp();
  const pieces = listFirstOutfit(state.items).map(item => ({ item }));

  const wear = async () => {
    const ids = pieces.map(({ item }) => item.id);
    if (await submitChange('POST', '/api/wear', { ids, occ: 'casual' }, 'Wearing')) {
      await welcome.leave();
    }
  };

  return (
    <section
      aria-label="Your first outfit"
      className="grid items-center gap-6 pt-3 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10"
    >
      <Stage className="py-3">
        <StagePicture pieces={pieces} />
      </Stage>
      <div className="mx-auto grid w-full max-w-md gap-2">
        <h1 className="text-xl font-medium">Your first outfit</h1>
        <p className="mb-2 text-[15px] text-muted-foreground">
          Add more clothes and Komoda makes a new one every day.
        </p>
        <PieceNames pieces={pieces} />
        <Button className="mt-2" disabled={welcome.isBusy} onClick={wear}>
          <Icon name="ok" />
          Wear this
        </Button>
        <div className="flex gap-2">
          <Button
            variant="outline"
            className="flex-1"
            disabled={welcome.isBusy}
            onClick={() => welcome.leave('add')}
          >
            <Icon name="plus" size={18} />
            Add more
          </Button>
          {!hasAnswers(state) && (
            <Button
              variant="outline"
              className="flex-1"
              disabled={welcome.isBusy}
              onClick={() => welcome.change({ step: 1 })}
            >
              Your fit and style
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

export function FirstOutfitStep({ welcome }: { welcome: Welcome }) {
  const { state } = useApp();

  if (welcome.isSaving) {
    return (
      <Frame welcome={welcome}>
        <SavingPieces welcome={welcome} />
      </Frame>
    );
  }

  return canMakeOutfit(state.items) ? (
    <Frame welcome={welcome} action="Done">
      <OutfitDone welcome={welcome} />
    </Frame>
  ) : (
    <Frame welcome={welcome} action="Later">
      <FirstOutfit heading="h1" className="lg:-mt-4" />
    </Frame>
  );
}
