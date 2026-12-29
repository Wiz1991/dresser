import { useDeferredValue, useMemo } from 'react';
import { OCCASION_INFO } from '../../../../domain/clothes/occasions.ts';
import { getMatches, getMatchLabel, type Match } from '../../../../domain/outfits/goes-with.ts';
import { getPieces } from '../../../../domain/outfits/outfit.ts';
import type { Item } from '../../../../domain/types.ts';
import { OutfitThumb } from '../../components/outfit/OutfitPicture.tsx';
import { useApp } from '../../lib/store.tsx';
import type { Look } from './looks.ts';

function MatchCard({ match, onOpen }: { match: Match; onOpen: (look: Look) => void }) {
  const items = getPieces(match.outfit);

  return (
    <li>
      <button
        type="button"
        aria-label={getMatchLabel(match)}
        onClick={() => onOpen({ items, occ: match.style })}
        className="group block w-full press-picture text-left text-[13px] leading-[18px]"
      >
        <OutfitThumb
          items={items}
          isFaded={item => match.inLaundry.includes(item.id)}
          className="mb-1.5 h-30 w-full"
        />
        <span className="block group-hover:underline underline-offset-4">
          {OCCASION_INFO[match.style].label}
        </span>
        <span className="block text-muted-foreground">
          {match.timesWorn ? `Worn ${match.timesWorn}×` : 'New'}
        </span>
        {match.inLaundry.length > 0 && (
          <span className="block text-muted-foreground">{match.inLaundry.length} in laundry</span>
        )}
      </button>
    </li>
  );
}

interface GoesWithProps {
  item: Item;
  onOpen: (look: Look) => void;
}

export function GoesWith({ item, onOpen }: GoesWithProps) {
  const { state } = useApp();
  const isReady = useDeferredValue(true, false);

  const matches = useMemo(
    () => (isReady ? getMatches(state, item) : []),
    [state.items, state.log, state.settings, item, isReady],
  );
  if (!matches.length) {
    return null;
  }

  return (
    <section aria-label="Goes with" className="border-t pt-4">
      <h2 className="mb-2 text-sm font-medium">Goes with</h2>
      <ul className="grid grid-cols-4 gap-2">
        {matches.map(match => (
          <MatchCard key={match.ids.join()} match={match} onOpen={onOpen} />
        ))}
      </ul>
    </section>
  );
}
