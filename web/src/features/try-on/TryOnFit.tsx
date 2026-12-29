import type { Item, TryOn } from '../../../../domain/types.ts';
import { GarmentThumb } from '../../components/GarmentThumb.tsx';
import { StateIcon } from '../../components/ui/StateIcon.tsx';
import { getGarmentLink } from '../../lib/garment.ts';
import { useApp } from '../../lib/store.tsx';
import { capitalise } from '../../lib/words.ts';
import { describeFit } from '../fit/fit-note.ts';
import { VerdictIcon } from '../fit/Verdict.tsx';
import { isProduct } from './try-ons.ts';

function FitOfPiece({ item }: { item: Item }) {
  const { state } = useApp();
  const note = describeFit(item, state);
  const row = 'flex min-h-[67px] items-center gap-3 py-1.5 no-underline';

  const facts = (
    <>
      <GarmentThumb item={item} className="h-[54px] w-11 p-0.5" />
      <span className="min-w-0">
        <span dir="auto" className="block truncate text-[15px]">
          {item.name}
        </span>
        <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <VerdictIcon verdict={note.k} />
          {note.text}
        </span>
      </span>
    </>
  );

  return (
    <li>
      {isProduct(item) ? (
        <div className={row}>{facts}</div>
      ) : (
        <a href={`${getGarmentLink(item)}/fit`} className={row}>
          {facts}
        </a>
      )}
    </li>
  );
}

export function TryOnFit({ items, tried }: { items: Item[]; tried: TryOn }) {
  const changes = tried.checks?.filter(check => !check.ok) ?? [];

  return (
    <>
      <h2 className="mb-2 font-medium">Fit</h2>
      <ul className="divide-y border-y" aria-label="Fit">
        {items.map(item => (
          <FitOfPiece key={item.id} item={item} />
        ))}
      </ul>
      {changes.length > 0 && (
        <ul className="mt-3 grid gap-1 text-[13px]" aria-label="Changed in the picture">
          {changes.map(change => (
            <li key={change.name} className="flex items-start gap-2 [&>svg]:mt-0.5">
              <StateIcon state="warn" />
              {capitalise((change.note || change.name).replace(/\.$/, ''))}
            </li>
          ))}
        </ul>
      )}
      {tried.state === 'ready' && (
        <p className="mt-3 text-[13px] text-muted-foreground">
          Worked out from sizes. The picture only shows the style.
        </p>
      )}
    </>
  );
}
