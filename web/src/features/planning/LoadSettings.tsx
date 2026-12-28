import { getDryingSteps, getMachineSteps } from '../../../../domain/laundry/wash-words.ts';
import type { Wash } from '../../../../domain/laundry/washes.ts';
import { keepOnOneLine, keepTimesTogether } from './load-words.ts';

/** What to select at the machine, in the order one does it, and below it how to dry. */
export function LoadSettings({ load }: { load: Wash }) {
  const drying = getDryingSteps(load);
  return (
    <>
      <span className="block text-sm">
        {getMachineSteps(load).map(keepOnOneLine).join('\u00a0· ')}
      </span>
      {drying.length > 0 && (
        <span className="flex flex-wrap gap-x-3 text-[13px] text-muted-foreground">
          {drying.map(text => (
            <span key={text}>{keepTimesTogether(text)}</span>
          ))}
        </span>
      )}
      {load.none && <span className="block text-[13px] text-warn">{load.none}</span>}
    </>
  );
}
