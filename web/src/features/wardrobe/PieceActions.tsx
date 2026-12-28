import type { ReactNode } from 'react';
import { getStatusAfterWearing } from '../../../../domain/clothes/cloth.ts';
import { getSlot } from '../../../../domain/clothes/kinds.ts';
import { getLocation } from '../../../../domain/laundry/availability.ts';
import { needsDryCleaning } from '../../../../domain/laundry/care.ts';
import { sortIntoWashes } from '../../../../domain/laundry/washes.ts';
import { exchangePiece } from '../../../../domain/outfits/outfit.ts';
import type { Item, Slot } from '../../../../domain/types.ts';
import { LaundryButton } from '../../components/LaundryButton.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { openTryOn } from '../../lib/route.ts';
import { useApp } from '../../lib/store.tsx';
import { hasAbility } from '../../lib/words.ts';
import { startLoad } from '../laundry/loads.ts';
import { useWornToday } from './use-worn-today.ts';

/** Nobody puts these on at home, so on their own they are the start of an outfit. */
const FOR_OUTSIDE: Slot[] = ['outer', 'shoes', 'extra'];

/** Puts it on top of what is on now, in the place of what cannot be worn with it. */
function useWear(item: Item) {
  const { state: state, submitChange, getItem } = useApp();
  const now = state.wearing;
  return () => {
    if (!now && !FOR_OUTSIDE.includes(getSlot(item))) {
      return submitChange('POST', '/api/home', { add: item.id }, 'Wearing');
    }
    const wornItems = now?.ids.flatMap(id => getItem(id) ?? []) ?? [];
    const wearing = {
      ids: exchangePiece(wornItems, undefined, item).map(piece => piece.id),
      occ: now?.occ ?? 'casual',
      change: !!now,
      ...(now?.planId && { planId: now.planId }),
    };
    return submitChange('POST', '/api/wear', wearing, 'Wearing');
  };
}

interface PieceAction {
  label: string;
  icon?: ReactNode;
  run: () => void;
}

function useBasketActions(item: Item): PieceAction[] {
  const { state: state, submitChange } = useApp();
  const isForCleaner = needsDryCleaning(item);
  const start = () =>
    startLoad(submitChange, sortIntoWashes([item], state.machine, state.settings)[0]);
  const takeOut = () =>
    submitChange('POST', '/api/laundry/basket', { ids: [item.id], on: false }, 'Removed');
  return [
    {
      label: isForCleaner ? 'Dropped off' : 'Start wash',
      icon: <Icon name={isForCleaner ? 'ok' : 'washing'} />,
      run: start,
    },
    { label: 'Remove', run: takeOut },
  ];
}

function useCleanActions(item: Item): PieceAction[] {
  const { submitChange } = useApp();
  const wear = useWear(item);
  const sendToLaundry = () =>
    submitChange('POST', '/api/piece', { id: item.id, to: 'basket' }, 'In laundry');
  const wearToday = { label: 'Wear today', icon: <Icon name="ok" />, run: wear };
  const laundry = {
    label: 'Laundry',
    icon: <Icon name="basket" size={18} />,
    run: sendToLaundry,
  };
  return getStatusAfterWearing(item) === 'wardrobe' ? [wearToday] : [wearToday, laundry];
}

/** What fits the place it is in, the most likely first. */
function useActionsNow(item: Item): PieceAction[] {
  const { state: state, submitChange } = useApp();
  const basketActions = useBasketActions(item);
  const cleanActions = useCleanActions(item);
  const markClean = () => submitChange('POST', '/api/laundry/dry', { ids: [item.id] }, 'Clean');
  const bringBack = () =>
    submitChange('PATCH', `/api/items/${item.id}`, { status: 'ready' }, 'Back');
  switch (getLocation(item, state.now, state.settings).k) {
    case 'basket':
      return basketActions;
    case 'washing':
    case 'drying':
      return [{ label: 'Clean', icon: <Icon name="clean" />, run: markClean }];
    case 'away':
      return [{ label: 'Back', run: bringBack }];
    default:
      return cleanActions;
  }
}

function ActionButtons({ item }: { item: Item }) {
  const outing = useWornToday(item);
  const actions = useActionsNow(item);
  if (outing) {
    return outing.home ? <LaundryButton item={item} outing={outing.id} size="default" /> : null;
  }
  return actions.map(({ label, icon, run }, index) => (
    // by place: after a tap the next action stands in the same button, which keeps the focus
    <Button key={index} variant={index ? 'outline' : 'default'} onClick={run}>
      {icon}
      {label}
    </Button>
  ));
}

/** The one or two things to do with it as it is now. */
export function PieceActions({ item }: { item: Item }) {
  const { state: state } = useApp();
  return (
    <div role="group" aria-label="Actions" className="grid gap-2">
      <div className="flex gap-2 *:flex-1 empty:hidden">
        <ActionButtons item={item} />
      </div>
      {hasAbility(state, 'tryon') && getSlot(item) !== 'base' && (
        <Button variant="outline" href={openTryOn([item])}>
          <Icon name="person" size={18} />
          Try on
        </Button>
      )}
    </div>
  );
}
