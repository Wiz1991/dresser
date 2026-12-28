import { clsx } from 'clsx';
import { getMachineSteps } from '../../../../domain/laundry/wash-words.ts';
import type { Wash } from '../../../../domain/laundry/washes.ts';

export function SettingLines({ wash, firstClassName }: { wash: Wash; firstClassName: string }) {
  const [programme, ...rest] = getMachineSteps(wash);
  const last = rest.length > 2 ? rest.pop() : undefined;

  return (
    <>
      <span className={clsx('block', firstClassName)}>{programme}</span>
      {rest.length > 0 && <span className="block">{rest.join(', ')}</span>}
      {last && <span className="block">{last}</span>}
      {wash.none && <span className="block text-base text-warn sm:text-xl">{wash.none}</span>}
    </>
  );
}
