import { Icon } from '../../components/ui/Icon.tsx';
import { cn } from '../../lib/cn.ts';
import { useApp } from '../../lib/store.tsx';
import { listWays, OTHER_WAYS, WAYS, type Way } from './add-ways.ts';

export const WayLinks = ({ open }: { open?: Way }) => {
  const ways = listWays(WAYS, useApp().state);

  return (
    <nav aria-label="Ways to add">
      <ul className={cn('grid gap-2', ways.length === 4 ? 'grid-cols-2' : 'grid-cols-3')}>
        {ways.map(way => (
          <li key={way.id} className={cn(ways.length === 5 && 'first:col-span-2')}>
            <a
              href={`#add-${way.id}`}
              aria-current={way === open ? 'true' : undefined}
              className="grid h-22 press place-content-center justify-items-center gap-2.5 rounded-md border text-center text-[15px] no-underline hover:bg-accent aria-[current]:border-foreground"
            >
              <Icon name={way.icon} size={24} />
              {way.name}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
};

export const OtherWayLinks = () => {
  const ways = listWays(OTHER_WAYS, useApp().state);

  return (
    <nav aria-label="Ways to add">
      <ul className={cn('grid gap-2', ways.length > 3 ? 'grid-cols-4' : 'grid-cols-3')}>
        {ways.map(way => (
          <li key={way.id}>
            <a
              href={`#add-${way.id}`}
              className="grid h-full min-h-18 press place-content-center justify-items-center gap-1.5 rounded-md border text-center text-[13px] leading-tight no-underline hover:bg-accent"
            >
              <Icon name={way.icon} size={20} />
              {way.shortName ?? way.name}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
};
