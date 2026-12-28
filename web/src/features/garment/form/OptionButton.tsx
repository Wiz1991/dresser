import type { ButtonHTMLAttributes } from 'react';
import { cn } from '../../../lib/cn.ts';

interface OptionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  isOn: boolean;
  isSquare?: boolean;
}

export const OptionButton = ({ isOn, isSquare, ...rest }: OptionButtonProps) => (
  <button
    type="button"
    {...rest}
    aria-pressed={isOn}
    className={cn(
      'h-11',
      isSquare && 'min-w-11',
      'rounded-md border px-3 text-sm hover:border-foreground aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background pointer-fine:h-9',
      isSquare && 'pointer-fine:min-w-9',
    )}
  />
);
