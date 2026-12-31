import type { ReactNode } from 'react';
import { HeaderAction, ScreenHeader } from '../../components/ScreenHeader.tsx';
import { DropdownMenuItem, MoreMenu } from '../../components/ui/dropdown-menu.tsx';
import { IconButton } from '../../components/ui/IconButton.tsx';
import { useApp } from '../../lib/store.tsx';
import { isSwitchedOff } from '../../lib/words.ts';
import { openAssistant } from '../assistant/assistant-store.ts';
import type { TripActions, TripView } from './use-trip.ts';

const printPage = () => setTimeout(() => print(), 50);

function TripMenu({ view, actions }: { view: TripView; actions: TripActions }) {
  const { trip, isPlanned } = view;
  const canReset = isPlanned && !!trip.swaps && !trip.packed.length;

  return (
    <MoreMenu className="shrink-0">
      {canReset && (
        <DropdownMenuItem onClick={actions.resetOutfits}>Reset outfits</DropdownMenuItem>
      )}
      <DropdownMenuItem onClick={actions.copyList}>Copy list</DropdownMenuItem>
      <DropdownMenuItem onClick={printPage}>Print</DropdownMenuItem>
      <DropdownMenuItem isDestructive onClick={actions.remove}>
        Delete
      </DropdownMenuItem>
    </MoreMenu>
  );
}

interface TripHeaderProps {
  view: TripView;
  actions: TripActions;
  isWide: boolean;
  nextStep: ReactNode;
}

export function TripHeader({ view, actions, isWide, nextStep }: TripHeaderProps) {
  const { state } = useApp();

  return (
    <ScreenHeader isAlone>
      <IconButton icon="back" label="Plan" href="#plan" className="-ml-3 shrink-0" />
      <h1 dir="auto" className="mr-auto truncate text-base font-medium lg:text-lg">
        {view.trip.place}
      </h1>
      {!view.isDone && !isSwitchedOff(state, 'assistant') && (
        <HeaderAction
          icon="edit"
          label="Change"
          onClick={() => openAssistant({ about: view.trip.id })}
        />
      )}
      {isWide && nextStep}
      <TripMenu view={view} actions={actions} />
    </ScreenHeader>
  );
}
