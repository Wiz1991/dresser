import { clsx } from 'clsx';
import type { Item } from '../../../../domain/types.ts';
import { GarmentPicture } from '../../components/GarmentPicture.tsx';
import { Stage } from '../../components/stage/OutfitStage.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { getGarmentLink } from '../../lib/garment.ts';
import { useApp } from '../../lib/store.tsx';
import { listWays, OTHER_WAYS, PHOTOS } from '../add/add-ways.ts';
import { describeNextPiece, type FirstPlace, findFirst } from './first-outfit.ts';

interface EmptyPlace {
  place: FirstPlace;
  name: string;
  box: string;
  viewBox: string;
  path: string;
  plus?: string;
}

const EMPTY_PLACES: EmptyPlace[] = [
  {
    place: 'bottom',
    name: 'Add trousers or a skirt',
    box: 'left-[31%] top-[45%] w-[32%] h-[54%] z-1',
    viewBox: '70 18 160 262',
    plus: 'self-start mt-[32%]',
    path: 'M98 26H202L214 110L222 272H170L150 122L130 272H78L86 110Z',
  },
  {
    place: 'upper',
    name: 'Add a top',
    box: 'left-[22%] top-0 w-1/2 h-[47%] z-2',
    viewBox: '24 26 252 250',
    path: 'M118 34C128 46 172 46 182 34L226 54L268 118L238 138L210 112V268H90V112L62 138L32 118L74 54Z',
  },
  {
    place: 'shoes',
    name: 'Add shoes',
    box: 'left-[70%] top-[76%] w-[27%] h-[23%] z-1',
    viewBox: '0 0 200 110',
    path: 'M14 24C30 34 52 32 64 18L112 54C140 64 182 62 188 88V98H14C8 74 10 46 14 24ZM12 82H188',
  },
];

const EmptyPlaceLink = ({ name, viewBox, path, plus }: EmptyPlace) => (
  <a href="#add-photos" aria-label={name} className="group grid size-full place-items-center">
    <svg
      viewBox={viewBox}
      className="col-start-1 row-start-1 size-full fill-tile stroke-muted-foreground group-hover:stroke-foreground"
      strokeWidth="1.5"
      strokeDasharray="6 5"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} vectorEffect="non-scaling-stroke" />
    </svg>
    <span className={clsx('col-start-1 row-start-1', plus)}>
      <Icon name="plus" />
    </span>
  </a>
);

const FilledPlace = ({ item }: { item: Item }) => (
  <a href={getGarmentLink(item)} className="block size-full">
    <GarmentPicture item={item} width={480} className="size-full object-contain" isEager />
  </a>
);

const OutfitToFill = ({ items }: { items: Item[] }) => (
  <div className="relative isolate mx-auto aspect-[1.05] w-full max-w-[min(420px,42dvh)] lg:max-w-[min(560px,58dvh)]">
    {EMPTY_PLACES.map(empty => {
      const item = findFirst(items, empty.place);

      return (
        <div key={empty.place} className={clsx('absolute', empty.box)}>
          {item ? <FilledPlace item={item} /> : <EmptyPlaceLink {...empty} />}
        </div>
      );
    })}
  </div>
);

function WaysToStart() {
  const { state, submitChange } = useApp();
  const toReview = state.drafts.filter(draft => draft.state !== 'working').length;
  const addSample = () => submitChange('POST', '/api/sample', undefined, 'Sample added');

  return (
    <>
      {toReview > 0 && (
        <Button href="#add">
          <Icon name="ok" />
          Check {toReview} added
        </Button>
      )}
      <Button href={`#add-${PHOTOS.id}`} variant={toReview ? 'outline' : 'default'}>
        <Icon name={PHOTOS.icon} />
        {PHOTOS.name}
      </Button>
      <div className="grid grid-cols-2 gap-2">
        {listWays(OTHER_WAYS, state).map(({ id, icon, name }) => (
          <Button key={id} href={`#add-${id}`} variant="outline" className="justify-start px-3">
            <Icon name={icon} size={18} />
            {name}
          </Button>
        ))}
        {!state.items.length && (
          <Button variant="outline" className="justify-start px-3" onClick={addSample}>
            <Icon name="wardrobe" size={18} />
            Sample wardrobe
          </Button>
        )}
      </div>
    </>
  );
}

export function FirstOutfit({ className }: { className?: string }) {
  const { items } = useApp().state;
  const { title, line } = describeNextPiece(items);

  return (
    <Stage className={className}>
      <section
        aria-label="First outfit"
        className="grid items-center gap-5 py-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-10 lg:px-10 lg:py-10"
      >
        <OutfitToFill items={items} />
        <div className="mx-auto grid w-full max-w-md gap-2">
          <h2 className="text-xl font-medium">{title}</h2>
          <p className="mb-3 text-[15px] text-muted-foreground">{line}</p>
          <WaysToStart />
        </div>
      </section>
    </Stage>
  );
}
