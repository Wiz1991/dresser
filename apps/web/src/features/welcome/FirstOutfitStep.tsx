import type { Item } from '@komoda/domain/types.ts';
import { type ReactNode, useEffect, useRef } from 'react';
import { Logo } from '../../components/Logo.tsx';
import { PieceNames, Stage, StagePicture } from '../../components/stage/OutfitStage.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { Spinner } from '../../components/ui/Spinner.tsx';
import { useApp } from '../../lib/store.tsx';
import { suggestDraftName } from '../add/drafts/draft-words.ts';
import { FirstOutfit } from '../first-outfit/FirstOutfit.tsx';
import { canMakeOutfit, describeOutfit, pickOutfit } from '../first-outfit/pick-outfit.ts';
import { useFirstPieces } from '../first-outfit/use-first-pieces.ts';
import type { Welcome } from './use-welcome.ts';
import { hasAnswers } from './welcome-progress.ts';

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

function useWear(welcome: Welcome) {
  const { submitChange } = useApp();

  return async (items: Item[]) => {
    const ids = items.map(({ id }) => id);
    const isWorn = await submitChange('POST', '/api/wear', { ids, occ: 'casual' }, 'Wearing');
    if (isWorn) {
      await welcome.leave();
    }

    return !!isWorn;
  };
}

function SavingPieces({ welcome }: { welcome: Welcome }) {
  const { state } = useApp();
  const { drafts, ready } = useFirstPieces();
  const wear = useWear(welcome);
  const hasBegun = useRef(false);

  const save = async () => {
    const saved: Item[] = [];

    for (const draft of ready) {
      const item = drafts.getItem(draft);
      const name = item.name || suggestDraftName(item);
      const kept = await drafts.accept(draft, { isQuiet: true, extra: { name } });
      if (!kept) {
        break;
      }

      saved.push(kept);
    }

    const clothes = [...state.items, ...saved];
    const isAllSaved = saved.length === ready.length && canMakeOutfit(clothes);

    if (isAllSaved && welcome.savingFor === 'wear' && (await wear(pickOutfit(clothes)))) {
      return;
    }

    const isAsking = isAllSaved && welcome.savingFor === 'questions';
    welcome.change({ savingFor: undefined, ...(isAsking && { step: 1 }) });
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
      <Spinner label="Making your outfit" />
    </div>
  );
}

function OutfitDone({ welcome }: { welcome: Welcome }) {
  const { state } = useApp();
  const wear = useWear(welcome);
  const outfit = pickOutfit(state.items);
  const pieces = outfit.map(item => ({ item }));
  const { line, more } = describeOutfit(outfit);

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
        <p className="mb-2 text-[15px] text-muted-foreground">{line}</p>
        <PieceNames pieces={pieces} />
        <Button className="mt-2" disabled={welcome.isBusy} onClick={() => wear(outfit)}>
          <Icon name="ok" />
          Wear this
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="flex-auto"
            disabled={welcome.isBusy}
            onClick={() => welcome.leave('add')}
          >
            <Icon name="plus" size={18} />
            {more}
          </Button>
          {!hasAnswers(state) && (
            <Button
              variant="outline"
              className="flex-auto"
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

const isWelcomeOpen = () => location.hash === '#welcome';

export function FirstOutfitStep({ welcome }: { welcome: Welcome }) {
  const { state } = useApp();

  if (welcome.savingFor) {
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
      <FirstOutfit
        heading="h1"
        className="lg:-mt-4"
        onSave={isWelcomeOpen() ? savingFor => welcome.change({ savingFor }) : undefined}
      />
    </Frame>
  );
}
