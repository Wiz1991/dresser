import type { Outfit } from '../../../domain/outfits/outfit.ts';
import type { Item, Slot } from '../../../domain/types.ts';
import { GarmentPicture } from './GarmentPicture.tsx';

type Place = [left: number, top: number, width: number];
type Places = Partial<Record<Slot, Place>>;

const UPPER: Slot[] = ['outer', 'mid', 'top'];
const SHOES: Place = [73, 62, 26];
const EXTRA: Place = [6, 61, 25];

const UPPER_PLACES: Record<number, Place[]> = {
  1: [[12, 3, 48]],
  2: [
    [3, 3, 45],
    [46, 1, 40],
  ],
  3: [
    [1, 3, 42],
    [34, 2, 37],
    [65, 1, 34],
  ],
};

function placeDress(outfit: Outfit): Places {
  const places: Places = { full: outfit.outer || outfit.mid ? [36, 8, 48] : [26, 5, 58] };

  if (outfit.outer) {
    places.outer = [1, 3, 42];
  }
  if (outfit.mid) {
    places.mid = outfit.outer ? [68, 2, 31] : [2, 4, 40];
  }

  return places;
}

function placeSeparates(outfit: Outfit): Places {
  const upper = UPPER.filter(slot => outfit[slot]);
  const places: Places = {};

  upper.forEach((slot, index) => {
    places[slot] = UPPER_PLACES[upper.length][index];
  });

  places.bottom = upper.length === 1 ? [50, 33, 43] : [37, 45, 38];
  return places;
}

function placePieces(outfit: Outfit) {
  const clothes = outfit.full ? placeDress(outfit) : placeSeparates(outfit);
  const places: Places = { ...clothes, shoes: SHOES, extra: EXTRA };

  return (Object.entries(places) as [Slot, Place][]).flatMap(([slot, [left, top, width]]) => {
    const item = outfit[slot];
    const style = { left: `${left}%`, top: `${top}%`, width: `${width}%` };
    return item ? [{ slot, item, style }] : [];
  });
}

interface OutfitCollageProps {
  outfit: Outfit;
  onPick?: (slot: Slot, item: Item) => void;
  pictureWidth?: number;
}

export function OutfitCollage({ outfit, onPick, pictureWidth = 480 }: OutfitCollageProps) {
  return (
    <div className="absolute inset-0 [container-type:size]">
      <div className="absolute inset-0 m-auto aspect-[1.05] w-[min(100cqw,105cqh)] [&>*]:absolute [&>*]:block [&_img]:aspect-[5/6] [&_img]:w-full [&_img]:object-contain">
        {placePieces(outfit).map(({ slot, item, style }) =>
          onPick ? (
            <button
              type="button"
              key={slot}
              style={style}
              onClick={() => onPick(slot, item)}
              aria-label={`Change the ${item.name}`}
            >
              <GarmentPicture item={item} width={pictureWidth} alt="" isWhole isEager />
            </button>
          ) : (
            <span key={slot} style={style}>
              <GarmentPicture item={item} width={pictureWidth} isWhole isEager />
            </span>
          ),
        )}
      </div>
    </div>
  );
}
