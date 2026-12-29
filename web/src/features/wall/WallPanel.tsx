import type { ReactNode } from 'react';
import { Drawing, type DrawingName } from '../../components/Drawing.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';

interface WallPanelProps {
  title: string;
  tools?: ReactNode;
  close: () => void;
  children: ReactNode;
}

export const WallPanel = ({ title, tools, close, children }: WallPanelProps) => (
  <div role="dialog" aria-label={title} className="flex min-h-0 flex-1 animate-fade flex-col gap-4">
    <div className="flex min-h-14 shrink-0 items-center justify-between gap-3 max-sm:flex-wrap">
      <h1 className="text-xl font-medium sm:text-[28px]">{title}</h1>
      <div className="flex gap-2">
        {tools}
        <Button
          variant="outline"
          className="h-14 w-18 shrink-0 [&_svg]:size-7!"
          aria-label="Close"
          title="Close"
          onClick={close}
        >
          <Icon name="close" />
        </Button>
      </div>
    </div>
    {children}
  </div>
);

interface CenteredMessageProps {
  title: string;
  drawing: DrawingName;
  children?: ReactNode;
}

export const CenteredMessage = ({ title, drawing, children }: CenteredMessageProps) => (
  <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 py-6 text-center [&>*:not(img)]:shrink-0">
    <Drawing name={drawing} className="max-h-[38vh] min-h-0 w-auto object-contain" />
    <h2 className="text-2xl font-medium">{title}</h2>
    {children}
  </div>
);
