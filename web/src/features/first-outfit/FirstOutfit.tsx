import { clsx } from 'clsx';
import { useState } from 'react';
import type { Item } from '../../../../domain/types.ts';
import { FileButton, FileInput } from '../../components/FileButton.tsx';
import { GarmentPicture } from '../../components/GarmentPicture.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { Spinner } from '../../components/ui/Spinner.tsx';
import { getGarmentLink } from '../../lib/garment.ts';
import { navigate } from '../../lib/route.ts';
import { useApp } from '../../lib/store.tsx';
import { useIsPhone } from '../../lib/use-is-phone.ts';
import { addMany } from '../add/photo-queue/take-photos.ts';
import { openFirstOutfit } from '../welcome/welcome-progress.ts';
import { PieceRows } from './PieceRows.tsx';
import { ASKING, describePlace, type FirstPlace, findNextPlace, PLACES } from './places.ts';
import { type FirstPieces, type PhotographedPiece, useFirstPieces } from './use-first-pieces.ts';

interface EmptyPlace {
  place: FirstPlace;
  box: string;
  viewBox: string;
  path: string;
  plus?: string;
}

const EMPTY_PLACES: EmptyPlace[] = [
  {
    place: 'bottom',
    box: 'left-[31%] top-[45%] w-[32%] h-[54%] z-1',
    viewBox: '70 18 160 262',
    plus: 'self-start mt-[32%]',
    path: 'M98 26H202L214 110L222 272H170L150 122L130 272H78L86 110Z',
  },
  {
    place: 'upper',
    box: 'left-[22%] top-0 w-1/2 h-[47%] z-2',
    viewBox: '24 26 252 250',
    path: 'M118 34C128 46 172 46 182 34L226 54L268 118L238 138L210 112V268H90V112L62 138L32 118L74 54Z',
  },
  {
    place: 'shoes',
    box: 'left-[70%] top-[76%] w-[27%] h-[23%] z-1',
    viewBox: '0 0 200 110',
    path: 'M14 24C30 34 52 32 64 18L112 54C140 64 182 62 188 88V98H14C8 74 10 46 14 24ZM12 82H188',
  },
];

interface EmptyPictureProps extends EmptyPlace {
  isNext: boolean;
}

const EmptyPicture = ({ place, viewBox, path, plus, isNext }: EmptyPictureProps) => (
  <div
    className={clsx(
      'relative grid size-full place-items-center rounded-md has-focus-visible:outline-2 has-focus-visible:outline-ring',
      !isNext && 'opacity-40',
    )}
  >
    <svg
      viewBox={viewBox}
      className={clsx(
        'col-start-1 row-start-1 size-full fill-tile',
        isNext ? 'stroke-foreground' : 'stroke-muted-foreground',
      )}
      strokeWidth="1.5"
      strokeDasharray="6 5"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} vectorEffect="non-scaling-stroke" />
    </svg>
    {isNext && (
      <>
        <span className={clsx('col-start-1 row-start-1', plus)}>
          <Icon name="plus" />
        </span>
        <FileInput
          isCamera={useIsPhone()}
          label={`Photo: ${ASKING[place].title}`}
          onFiles={addMany}
        />
      </>
    )}
  </div>
);

const isPhotographed = (piece: Item | PhotographedPiece): piece is PhotographedPiece =>
  'state' in piece;

function FilledPicture({ piece }: { piece: Item | PhotographedPiece }) {
  if (!isPhotographed(piece)) {
    return (
      <a href={getGarmentLink(piece)} className="block size-full">
        <GarmentPicture item={piece} width={480} className="size-full object-contain" isEager />
      </a>
    );
  }

  return (
    piece.picture && (
      <img
        src={piece.picture}
        alt=""
        className={clsx(
          'garment size-full object-contain',
          piece.state === 'reading' && 'opacity-60',
        )}
      />
    )
  );
}

interface OutfitToFillProps {
  filled: FirstPieces['filled'];
  next?: FirstPlace;
}

const OutfitToFill = ({ filled, next }: OutfitToFillProps) => (
  <div className="relative isolate mx-auto aspect-[1.05] w-full max-w-[min(420px,42dvh)] lg:max-w-[min(560px,58dvh)]">
    {EMPTY_PLACES.map(empty => {
      const piece = filled[empty.place];

      return (
        <div key={empty.place} className={clsx('absolute', empty.box)}>
          {piece ? (
            <FilledPicture piece={piece} />
          ) : (
            <EmptyPicture {...empty} isNext={empty.place === next} />
          )}
        </div>
      );
    })}
  </div>
);

interface PhotoButtonsProps {
  place: FirstPlace;
  onLeaveOut: () => void;
}

function PhotoButtons({ place, onLeaveOut }: PhotoButtonsProps) {
  const isPhone = useIsPhone();

  return (
    <div className="flex flex-wrap gap-2">
      {isPhone && (
        <FileButton isCamera className="flex-1" onFiles={addMany}>
          <Icon name="camera" />
          Take photo
        </FileButton>
      )}
      <FileButton
        isMultiple
        variant={isPhone ? 'outline' : 'default'}
        className={clsx(!isPhone && 'flex-1')}
        onFiles={addMany}
      >
        {isPhone ? 'Library' : 'Choose photo'}
      </FileButton>
      {place === 'shoes' && (
        <Button variant="outline" onClick={onLeaveOut}>
          No shoes
        </Button>
      )}
    </div>
  );
}

function OtherStarts({ hasSample }: { hasSample: boolean }) {
  const { submitChange } = useApp();

  const addSample = async () => {
    const isAdded = await submitChange('POST', '/api/sample', undefined, 'Sample added');
    if (isAdded && location.hash === '#welcome') {
      navigate('today');
    }
  };

  return (
    <div className="mt-2 flex flex-wrap gap-x-5 text-sm">
      <a href="#add" className={QUIET_LINK}>
        Barcode, shop link or receipt
      </a>
      {hasSample && (
        <button type="button" className={QUIET_LINK} onClick={addSample}>
          Sample wardrobe
        </button>
      )}
    </div>
  );
}

const QUIET_LINK =
  'inline-flex min-h-11 items-center text-muted-foreground underline underline-offset-4 hover:text-foreground';

function describeStep(
  next: FirstPlace | undefined,
  { filled, isReading, isEnough }: Pick<FirstPieces, 'filled' | 'isReading' | 'isEnough'>,
) {
  if (next) {
    return describePlace(next, filled);
  }
  if (isReading) {
    return { title: 'Reading your photos', line: 'Name, kind and colour are filled in for you.' };
  }

  return isEnough
    ? { title: 'That’s an outfit', line: 'Check the names, then see your outfit.' }
    : { title: 'Almost done', line: 'Answer the question below.' };
}

interface FirstOutfitProps {
  className?: string;
  heading?: 'h1' | 'h2';
}

export function FirstOutfit({ className, heading: Heading = 'h2' }: FirstOutfitProps) {
  const { state } = useApp();
  const [isWithoutShoes, setIsWithoutShoes] = useState(false);
  const firstPieces = useFirstPieces();
  const { drafts, pieces, filled, isReading, isEnough } = firstPieces;
  const missing = findNextPlace(filled);
  const next = missing === 'shoes' && isWithoutShoes ? undefined : missing;
  const { title, line } = describeStep(next, firstPieces);

  const show = () => {
    openFirstOutfit(state.who ?? '', true);
    navigate('welcome');
  };

  return (
    <div className={clsx('bare', className)}>
      <section
        aria-label="First outfit"
        className="grid items-center gap-5 py-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10 lg:px-10 lg:py-10"
      >
        <OutfitToFill filled={filled} next={next} />
        <div className="mx-auto grid w-full max-w-md gap-2">
          <div className="flex items-baseline justify-between gap-4">
            <Heading className="text-xl font-medium">{title}</Heading>
            {next && (
              <span className="text-sm whitespace-nowrap text-muted-foreground">
                {PLACES.indexOf(next) + 1} of {PLACES.length}
              </span>
            )}
          </div>
          <p className="mb-3 text-[15px] text-muted-foreground">{line}</p>
          {next && <PhotoButtons place={next} onLeaveOut={() => setIsWithoutShoes(true)} />}
          {!next && isReading && <Spinner label="A few seconds" />}
          {!next && !isReading && isEnough && (
            <Button onClick={show}>
              See your outfit
              <Icon name="next" size={18} />
            </Button>
          )}
          <PieceRows pieces={pieces} drafts={drafts} />
          {next && <OtherStarts hasSample={!state.items.length && !pieces.length} />}
        </div>
      </section>
    </div>
  );
}
