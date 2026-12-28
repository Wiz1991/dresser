import { useMemo } from 'react';
import { createItem } from '../../../../domain/clothes/item-from.ts';
import { getSlot, TYPES } from '../../../../domain/clothes/kinds.ts';
import { getKindName } from '../../../../domain/clothes/names.ts';
import { buildOutfits } from '../../../../domain/outfits/build-outfits.ts';
import { getPieces } from '../../../../domain/outfits/outfit.ts';
import { getOutfitContext } from '../../../../domain/planning/weather.ts';
import { isSameColour } from '../../../../domain/stylist/tones.ts';
import type { GarmentFit, GarmentType, Item, State } from '../../../../domain/types.ts';
import { GarmentPicture } from '../../components/GarmentPicture.tsx';
import { getGarmentLink } from '../../lib/garment.ts';
import { useApp } from '../../lib/store.tsx';

const USUAL_COLOURS: Partial<Record<GarmentType, string>> = {
  jeans: '#2b3f66',
  shirt: '#dfe5ee',
  dress: '#3a3c42',
  chinos: '#b7a27f',
  trousers: '#4a4d55',
  coat: '#3b3d42',
};

const PLAIN_COLOUR = '#5f6f86';
const SMART_FORMALITY = 3.6;
const MOST_MATCHES = 5;

interface Product {
  type: GarmentType;
  name: string;
  size: string;
  fit?: GarmentFit;
  about?: Partial<Item>;
}

export const createProductItem = ({ type, name, size, fit, about }: Product): Item =>
  createItem({
    hex: USUAL_COLOURS[type] ?? PLAIN_COLOUR,
    texture: TYPES[type].slot === 'bottom' ? 'twill' : 'jersey',
    ...about,
    type,
    name: name || `The ${getKindName({ type })}`,
    size,
    fit,
    id: 'check',
  });

function listGoesWith(state: State, item: Item): Item[] {
  const own = state.items.filter(other => !other.home && !other.sport && other.status !== 'away');
  const formality = item.f ?? TYPES[item.type].f;
  const style = formality >= SMART_FORMALITY ? 'smart' : 'casual';
  const part = getSlot(item);
  const temp = part === 'outer' || part === 'mid' ? 9 : 17;

  const best = buildOutfits(
    [...own, item],
    { ...getOutfitContext(state, style), temp, rain: false },
    { lock: { [part]: item }, n: 3 },
  );

  return [...new Set(best.flatMap(({ o: outfit }) => getPieces(outfit)))]
    .filter(other => other.id !== item.id && getSlot(other) !== 'extra')
    .slice(0, MOST_MATCHES);
}

const MOST_ALIKE = 5;

export function ProductMatches({ product }: { product: Item }) {
  const { state } = useApp();
  const { items } = state;
  const { type, hex } = product;

  const alike = useMemo(
    () =>
      items.filter(item => item.type === type && isSameColour(item.hex, hex)).slice(0, MOST_ALIKE),
    [items, type, hex],
  );

  const goesWith = useMemo(() => listGoesWith(state, product), [items, type, hex]);

  return (
    <>
      <OwnedRow title="You own" items={alike} />
      <OwnedRow title="Goes with" items={goesWith} />
    </>
  );
}

function OwnedRow({ title, items }: { title: string; items: Item[] }) {
  if (!items.length) {
    return null;
  }

  return (
    <div>
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      <ul className="grid max-w-md grid-cols-5 gap-2" aria-label={title}>
        {items.map(item => (
          <li key={item.id}>
            <a
              href={getGarmentLink(item)}
              title={item.name}
              aria-label={item.name}
              className="relative block aspect-[4/5] bg-tile"
            >
              <GarmentPicture item={item} width={240} alt="" isTile />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
