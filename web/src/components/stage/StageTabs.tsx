import { cva } from 'class-variance-authority';
import { DoorOpen, House, type LucideIcon } from 'lucide-react';
import type { Stage, StageTab } from './stage.ts';

const tabClass = cva(
  'flex items-center justify-center rounded-md whitespace-nowrap text-muted-foreground transition-[color,scale] duration-200 [-webkit-tap-highlight-color:transparent] hover:text-foreground active:scale-95 aria-pressed:text-background',
  {
    variants: {
      size: {
        default: 'min-h-11 gap-2 px-4 text-[15px] max-[19rem]:px-1',
        big: 'min-h-14 gap-1.5 px-2 text-[15px] sm:min-h-19 sm:gap-3 sm:px-5 sm:text-2xl',
      },
    },
  },
);

const ICON_SIZES = { default: 20, big: 28 };

const TABS: [tab: StageTab, label: string, icon: LucideIcon][] = [
  ['home', 'Home', House],
  ['out', 'Going out', DoorOpen],
];

interface StageTabsProps {
  stage: Stage;
  onChoose: (tab: StageTab) => void;
  size?: 'default' | 'big';
}

export const StageTabs = ({ stage, onChoose, size = 'default' }: StageTabsProps) => (
  <div
    role="group"
    aria-label="What to wear"
    className="slides grid flex-auto shrink-0 grid-cols-[1fr_1fr] gap-1 sm:max-w-md"
  >
    {TABS.map(([tab, label, TabIcon]) => {
      const isChosen = tab === stage.tab;
      const isCurrent = tab === stage.currentTab;

      return (
        <button
          key={tab}
          type="button"
          aria-pressed={isChosen}
          aria-label={isCurrent ? `${label}, on now` : label}
          onClick={() => onChoose(tab)}
          className={tabClass({ size })}
        >
          <span className="relative shrink-0">
            <TabIcon size={ICON_SIZES[size]} strokeWidth={1.5} aria-hidden="true" />
            {isCurrent && !isChosen && (
              <span className="absolute -top-0.5 -right-1.5 size-1.5 rounded-full bg-foreground" />
            )}
          </span>
          <span>{label}</span>
        </button>
      );
    })}
  </div>
);
