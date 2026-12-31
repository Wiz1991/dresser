import type { Item } from '@komoda/domain/types.ts';
import { clsx } from 'clsx';
import { FileButton } from '../../components/FileButton.tsx';
import { OutfitPicture } from '../../components/outfit/OutfitPicture.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { getGarmentLink } from '../../lib/garment.ts';
import { navigate } from '../../lib/route.ts';
import { useApp } from '../../lib/store.tsx';
import { useIsPhone } from '../../lib/use-is-phone.ts';
import { addMany } from '../add/photo-queue/take-photos.ts';
import { hasAnswers, openFirstOutfit, type SavingFor } from '../welcome/welcome-progress.ts';
import { ClothesOutlines } from './ClothesOutlines.tsx';
import { PieceRows } from './PieceRows.tsx';
import { describeMissing, describeOutfit } from './pick-outfit.ts';
import { type FirstPieces, type PhotographedPiece, useFirstPieces } from './use-first-pieces.ts';

type Step = 'reading' | 'outfit' | 'question' | 'missing';

function findStep({ reading, isEnough, unclear }: FirstPieces): Step {
  if (reading.length) {
    return 'reading';
  }
  if (isEnough) {
    return 'outfit';
  }

  return unclear ? 'question' : 'missing';
}

function describeStep(step: Step, { reading, outfit, unclear, clothes }: FirstPieces) {
  if (step === 'reading') {
    const photos = reading.length > 1 ? 'photos' : 'photo';
    return { title: `Reading your ${photos}`, line: 'You can add the next one now.' };
  }

  if (step === 'outfit') {
    return { title: 'Your first outfit', line: describeOutfit(outfit).line };
  }
  if (step === 'missing') {
    return describeMissing(clothes);
  }

  return unclear?.item.type
    ? { title: 'Which one is it?', line: 'Komoda found more than one that fits your photo.' }
    : { title: 'What is this?', line: 'Choose what is in the photo.' };
}

const PhotoAlone = ({ piece }: { piece: PhotographedPiece }) => (
  <img
    src={piece.picture}
    alt=""
    className={clsx(
      'garment mx-auto h-full max-w-full object-contain',
      piece.state === 'reading' && 'opacity-60',
    )}
  />
);

function StepPicture({ step, firstPieces }: { step: Step; firstPieces: FirstPieces }) {
  const { outfit, reading, unclear } = firstPieces;
  const alone = step === 'question' || !outfit.length ? (unclear ?? reading[0]) : undefined;

  if (alone?.picture) {
    return <PhotoAlone piece={alone} />;
  }

  return outfit.length ? (
    <OutfitPicture items={outfit} shape="wide" pictureWidth={640} className="h-full" />
  ) : (
    <ClothesOutlines />
  );
}

function PhotoButtons() {
  const isPhone = useIsPhone();

  return (
    <div className="flex gap-2">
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
        {isPhone ? 'Library' : 'Choose photos'}
      </FileButton>
    </div>
  );
}

interface OutfitButtonsProps {
  outfit: Item[];
  onSave: (savingFor: SavingFor) => void;
}

function OutfitButtons({ outfit, onSave }: OutfitButtonsProps) {
  const { state } = useApp();
  const isPhone = useIsPhone();

  return (
    <div className="grid gap-2">
      <Button onClick={() => onSave('wear')}>
        <Icon name="ok" />
        Wear this
      </Button>
      <FileButton isCamera={isPhone} isMultiple={!isPhone} variant="outline" onFiles={addMany}>
        <Icon name="plus" size={18} />
        {describeOutfit(outfit).more}
      </FileButton>
      {!hasAnswers(state) && (
        <Button variant="outline" onClick={() => onSave('questions')}>
          Your fit and style
        </Button>
      )}
    </div>
  );
}

const QUIET_LINK =
  'inline-flex min-h-11 items-center text-muted-foreground underline underline-offset-4 hover:text-foreground';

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

const SavedClothes = ({ items }: { items: Item[] }) => (
  <ul aria-label="Your clothes" className="mt-3 divide-y border-y empty:hidden">
    {items.map(item => (
      <li key={item.id}>
        <a
          href={getGarmentLink(item)}
          className="flex min-h-11 items-center text-[15px] underline-offset-4 hover:underline"
        >
          <span className="truncate">{item.name}</span>
        </a>
      </li>
    ))}
  </ul>
);

interface FirstOutfitProps {
  className?: string;
  heading?: 'h1' | 'h2';
  onSave?: (savingFor: SavingFor) => void;
}

export function FirstOutfit({ className, heading: Heading = 'h2', onSave }: FirstOutfitProps) {
  const { state } = useApp();
  const firstPieces = useFirstPieces();
  const { drafts, pieces, outfit } = firstPieces;
  const step = findStep(firstPieces);
  const { title, line } = describeStep(step, firstPieces);

  const openWelcome = (savingFor: SavingFor) => {
    openFirstOutfit(state.who ?? '', savingFor);
    navigate('welcome');
  };

  return (
    <div className={clsx('bare', className)}>
      <section
        aria-label="First outfit"
        className="grid items-center gap-5 py-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10 lg:px-10 lg:py-10"
      >
        <div className="mx-auto h-[min(340px,40dvh)] w-full max-w-md lg:h-[min(520px,56dvh)] lg:max-w-xl">
          <StepPicture step={step} firstPieces={firstPieces} />
        </div>
        <div className="mx-auto grid w-full max-w-md gap-2">
          <Heading className="text-xl font-medium text-balance">{title}</Heading>
          <p className="mb-3 text-[15px] text-muted-foreground">{line}</p>
          {step === 'outfit' && <OutfitButtons outfit={outfit} onSave={onSave ?? openWelcome} />}
          {(step === 'reading' || step === 'missing') && <PhotoButtons />}
          <PieceRows pieces={pieces} drafts={drafts} />
          <SavedClothes items={state.items} />
          {!pieces.length && <OtherStarts hasSample={!state.items.length} />}
        </div>
      </section>
    </div>
  );
}
