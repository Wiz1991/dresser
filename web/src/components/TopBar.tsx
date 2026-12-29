import { type ReactNode, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const SPOT_ID = 'bar-spot';
const WIDE = '(min-width: 64rem)';
const isLow = () => !matchMedia(WIDE).matches;

interface TopBarProps {
  children: ReactNode;
  isAlone?: boolean;
}

export function TopBar({ children, isAlone }: TopBarProps) {
  const [spot, setSpot] = useState<HTMLElement | null>(null);
  const [low, setLow] = useState(isLow);

  useLayoutEffect(() => {
    const look = () => setLow(isLow());
    setSpot(document.getElementById(SPOT_ID));
    addEventListener('resize', look);
    return () => removeEventListener('resize', look);
  }, []);

  if (!spot) {
    return null;
  }

  const row = (
    <div data-alone={isAlone || undefined} className="flex w-full items-center gap-1">
      {children}
    </div>
  );

  return low ? createPortal(row, spot) : <div className="mb-3">{row}</div>;
}

export const TopBarSpot = () => (
  <div id={SPOT_ID} className="flex min-w-0 flex-1 empty:hidden lg:hidden" />
);

export const TOP_BAR =
  'max-lg:[&:has(#bar-spot:not(:empty))_[data-logo]]:hidden max-lg:[&:has([data-alone])_[data-you]]:hidden';
