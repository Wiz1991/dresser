import { clsx } from 'clsx';
import type { ReactNode } from 'react';
import { addDays } from '../../../../domain/time.ts';
import type { Item } from '../../../../domain/types.ts';
import { OutfitPicture } from '../../components/outfit/OutfitPicture.tsx';
import { StageTabs } from '../../components/stage/StageTabs.tsx';
import { StyleSelect } from '../../components/stage/StyleSelect.tsx';
import { type Stage, showTab } from '../../components/stage/stage.ts';
import { Button } from '../../components/ui/button.tsx';
import { Icon, type IconName } from '../../components/ui/Icon.tsx';
import { describeGarment } from '../../lib/garment.ts';
import { formatFullDate, getStatusText, getWornNote } from '../../lib/words.ts';
import type { Wall } from './use-wall.ts';
import { CenteredMessage } from './WallPanel.tsx';
import { MAIN_BUTTON, MUTED, SMALL_BUTTON } from './wall-classes.ts';

interface ActionProps {
  icon: IconName;
  isOutline?: boolean;
  className?: string;
  onClick: () => void;
  children: ReactNode;
}

const Action = ({ icon, isOutline, className, onClick, children }: ActionProps) => (
  <Button
    variant={isOutline ? 'outline' : 'default'}
    className={clsx(MAIN_BUTTON, className)}
    onClick={onClick}
  >
    <Icon name={icon} />
    {children}
  </Button>
);

function WallActions({ wall, isFit }: { wall: Wall; isFit: boolean }) {
  const { view, setOpen } = wall;
  const { mode, suggested, needsWash } = view;
  const { current, toPutAway } = view.outings;

  return (
    <div
      className={clsx(
        'flex shrink-0 flex-wrap items-center gap-2 bg-background empty:hidden',
        !isFit &&
          'sticky bottom-0 max-[19rem]:static py-2 pb-[max(.5rem,env(safe-area-inset-bottom,0px))]',
      )}
    >
      {toPutAway && !suggested && (
        <Action
          icon="ok"
          isOutline
          onClick={() => setOpen({ kind: 'coming-home', outingId: toPutAway.id })}
        >
          Put away
        </Action>
      )}
      {mode === 'wearing' && (
        <Action icon="close" isOutline className="sm:flex-none sm:px-5!" onClick={wall.stopWearing}>
          Not wearing this
        </Action>
      )}
      {current && (mode === 'wearing' || mode === 'home') && (
        <Action icon="house" onClick={() => setOpen({ kind: 'coming-home', outingId: current.id })}>
          Back home
        </Action>
      )}
      {suggested && (
        <Action icon="refresh" isOutline onClick={wall.showAnother}>
          Different outfit
        </Action>
      )}
      {suggested && (
        <Action icon="ok" isOutline={needsWash} onClick={wall.wear}>
          Wear this
        </Action>
      )}
      {needsWash && (
        <Action icon="basket" onClick={() => setOpen({ kind: 'laundry' })}>
          Laundry
        </Action>
      )}
      {mode === 'home' && !current && view.items.length > 0 && (
        <Action icon="plus" isOutline onClick={() => setOpen({ kind: 'home-piece' })}>
          Add
        </Action>
      )}
    </div>
  );
}

const getTitle = ({ tab, chosen }: Stage) => (tab === 'home' ? 'Home' : chosen.label);

export function OutfitView({ wall, isFit }: { wall: Wall; isFit: boolean }) {
  const { state, view, close } = wall;
  const { trip, stage } = view;

  return (
    <>
      <h1 className="sr-only">{trip ? trip.place : getTitle(stage)}</h1>
      <div className="flex min-h-0 flex-1 animate-fade flex-col">
        <Clothes wall={wall} isFit={isFit} />
      </div>
      {!trip && state.items.length > 0 && (
        <div className="flex shrink-0 flex-col-reverse justify-between gap-2 sm:flex-row">
          <StageTabs
            size="big"
            stage={stage}
            onChoose={tab => {
              close();
              showTab(stage, tab);
            }}
          />
          {stage.tab === 'out' && <StyleSelect isBig stage={stage} onChoose={close} />}
        </div>
      )}
      <WallActions wall={wall} isFit={isFit} />
    </>
  );
}

function Clothes({ wall, isFit }: { wall: Wall; isFit: boolean }) {
  const { trip, items, mode } = wall.view;

  if (trip) {
    return (
      <CenteredMessage title={trip.place} drawing="suitcase">
        <p className="text-lg text-muted-foreground">
          Back {formatFullDate(addDays(trip.from, trip.days))}
        </p>
      </CenteredMessage>
    );
  }

  if (!items.length) {
    return <NoClothes wall={wall} />;
  }

  const describe = mode === 'home' ? describeHomePiece : describeOutfitPiece;
  const pieces = items.map(item => describe(wall, item));
  const find = (item: Item) => pieces.find(piece => piece.item === item);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <OutfitPicture
        items={items}
        shape="wide"
        pictureWidth={900}
        className={isFit ? 'min-h-0 flex-1' : 'h-[52dvh]'}
        isFaded={item => !!find(item)?.isFaded}
        onPick={item => find(item)?.onTap?.()}
      />
      <ul className="flex shrink-0 flex-wrap gap-x-6 gap-y-2">
        {pieces.map(piece => (
          <WallPiece key={piece.item.id} piece={piece} />
        ))}
      </ul>
    </div>
  );
}

interface Piece {
  item: Item;
  isFaded: boolean;
  note?: string;
  onTap?: () => void;
  action?: ReactNode;
}

function WallPiece({ piece: { item, isFaded, note, onTap, action } }: { piece: Piece }) {
  const words = (
    <>
      <span dir="auto" className={clsx('block truncate text-base sm:text-xl', isFaded && MUTED)}>
        {item.name}
      </span>
      <span className={clsx('block min-h-5 truncate text-sm sm:min-h-6 sm:text-base', MUTED)}>
        {note}
      </span>
    </>
  );

  return (
    <li className="flex max-w-full min-w-0 items-center gap-4">
      {onTap ? (
        <button
          type="button"
          className="min-h-14 min-w-0 press-row text-left"
          aria-label={`Change ${item.name}`}
          onClick={onTap}
        >
          {words}
        </button>
      ) : (
        <div className="min-h-14 min-w-0">{words}</div>
      )}
      {action}
    </li>
  );
}

function describeHomePiece(wall: Wall, item: Item): Piece {
  const { state, view, setOpen, sendToLaundry } = wall;
  const isOff = view.isOffAtHome(item);

  return {
    item,
    isFaded: isOff,
    note: isOff ? describeGarment(item, state) : getWornNote(item, state),
    onTap: () => setOpen({ kind: 'home-piece', item }),
    action: !isOff && !view.outings.current && (
      <Button
        variant="outline"
        className={`${SMALL_BUTTON} shrink-0`}
        aria-label={`${item.name}: laundry`}
        onClick={() => sendToLaundry(item)}
      >
        <Icon name="basket" />
        Laundry
      </Button>
    ),
  };
}

function describeOutfitPiece(wall: Wall, item: Item): Piece {
  const { state, view, suggestion, setOpen } = wall;
  const isWearing = view.mode === 'wearing';
  const isNotReady = suggestion.needs.includes(item);

  if (isWearing && view.outings.current!.did[item.id]) {
    return { item, isFaded: true, note: describeGarment(item, state) };
  }

  return {
    item,
    isFaded: !isWearing && isNotReady,
    note: isNotReady ? getStatusText(item, state.settings) : getWornNote(item, state),
    onTap: () => setOpen({ kind: 'swap', item }),
  };
}

const LinkButton = ({ href, children }: { href: string; children: ReactNode }) => (
  <Button variant="outline" className={SMALL_BUTTON} href={href}>
    {children}
  </Button>
);

function NoClothes({ wall }: { wall: Wall }) {
  const { state, view, isTablet, setOpen } = wall;

  if (!state.items.length) {
    return (
      <CenteredMessage title="No clothes yet" drawing="empty">
        {!isTablet && (
          <LinkButton href="#add">
            <Icon name="plus" />
            Add clothes
          </LinkButton>
        )}
      </CenteredMessage>
    );
  }

  if (view.mode === 'home') {
    return (
      <CenteredMessage title="What do you wear at home?" drawing="hangers">
        <Button className={SMALL_BUTTON} onClick={() => setOpen({ kind: 'home' })}>
          <Icon name="wardrobe" />
          Choose
        </Button>
      </CenteredMessage>
    );
  }

  if (!view.obstacle) {
    return null;
  }

  const { title, drawing, link } = view.obstacle;

  return (
    <CenteredMessage title={title} drawing={drawing}>
      {link && !isTablet && <LinkButton href={link[0]}>{link[1]}</LinkButton>}
    </CenteredMessage>
  );
}
