import { getPieces } from '../../../../domain/outfits/outfit.ts';
import type { Planned } from '../../../../domain/planning/planned-use.ts';
import { OutfitThumb } from '../../components/outfit/OutfitPicture.tsx';
import { formatFullDate, formatTimeOfDay } from '../../lib/words.ts';
import { MUTED } from './wall-classes.ts';

export function NextPlan({ coming: [next] }: { coming: Planned[] }) {
  if (!next) {
    return null;
  }

  const { plan, pick } = next;

  return (
    <section
      aria-label="Next"
      className="mb-auto flex items-center gap-4 border-t pt-4 [@media(max-height:760px)]:hidden"
    >
      {pick && <OutfitThumb items={getPieces(pick.o)} className="h-24 w-22" />}
      <p className="min-w-0 text-xl leading-7">
        <span className="line-clamp-2">{plan.title}</span>
        <span className={MUTED}>
          {formatFullDate(plan.at)} {formatTimeOfDay(plan.at)}
        </span>
      </p>
    </section>
  );
}
