import { Field as FieldPrimitive } from '@base-ui/react/field';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';
import { Switch } from './switch.tsx';

interface FieldProps {
  label: string;
  unit?: string;
  hint?: ReactNode;
  isUnsure?: boolean;
  isMissing?: boolean;
  isWrong?: boolean;
  error?: string | false;
  className?: string;
  children: ReactNode;
}

export const Field = ({
  label,
  unit,
  hint,
  isUnsure,
  isMissing,
  isWrong,
  error,
  className,
  children,
}: FieldProps) => (
  <FieldPrimitive.Root
    invalid={!!error || isWrong || isMissing}
    className={cn('grid content-start gap-1.5 text-sm', className)}
  >
    <div className="flex items-baseline justify-between gap-2">
      <FieldPrimitive.Label>
        {label}
        {unit && <span className="sr-only">, {unit}</span>}
      </FieldPrimitive.Label>
      {(isMissing || isUnsure) && (
        <FieldPrimitive.Description
          className={cn('text-xs font-medium', isMissing ? 'text-destructive' : 'text-warn')}
        >
          {isMissing ? 'Required' : 'Check'}
        </FieldPrimitive.Description>
      )}
    </div>
    {children}
    {(error || hint) && (
      <FieldPrimitive.Description
        className={cn('text-[13px]', error ? 'text-destructive' : 'text-muted-foreground')}
      >
        {error || hint}
      </FieldPrimitive.Description>
    )}
  </FieldPrimitive.Root>
);

interface ToggleRowProps {
  isOn: boolean;
  onChange: (isOn: boolean) => void;
  children: ReactNode;
}

export const ToggleRow = ({ isOn, onChange, children }: ToggleRowProps) => (
  <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 text-[15px]">
    <span>{children}</span>
    <Switch checked={isOn} onCheckedChange={onChange} />
  </label>
);
