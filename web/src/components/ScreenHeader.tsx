import type { ReactNode } from 'react';
import { useWide } from '../lib/use-is-wide.ts';
import { TopBar } from './TopBar.tsx';
import { Button } from './ui/button.tsx';
import { Icon, type IconName } from './ui/Icon.tsx';
import { IconButton } from './ui/IconButton.tsx';

interface ScreenHeaderProps {
  children: ReactNode;
  isAlone?: boolean;
}

export const ScreenHeader = ({ children, isAlone }: ScreenHeaderProps) =>
  useWide() ? (
    <div className="mb-3 flex min-h-11 items-center gap-2">{children}</div>
  ) : (
    <TopBar isAlone={isAlone}>{children}</TopBar>
  );

interface HeaderActionProps {
  icon: IconName;
  label: string;
  text?: string;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}

export function HeaderAction({ text, ...action }: HeaderActionProps) {
  const isWide = useWide();
  const { icon, label, href, onClick, disabled, className = '' } = action;

  if (!isWide) {
    return <IconButton {...action} className={`shrink-0 ${className}`} />;
  }

  return (
    <Button
      variant="outline"
      href={href}
      aria-label={text && label}
      className={className}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon name={icon} size={18} />
      {text ?? label}
    </Button>
  );
}
