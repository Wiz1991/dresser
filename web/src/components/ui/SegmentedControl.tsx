import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';
import { Button } from './button.tsx';

interface SegmentedControlProps<Value extends string> {
  value: Value | '';
  onChange: (value: Value) => void;
  options: [value: Value, text: string][];
  label: string;
  isBig?: boolean;
}

export const SegmentedControl = <Value extends string>({
  value,
  onChange,
  options,
  label,
  isBig,
}: SegmentedControlProps<Value>) => (
  <ToggleGroup
    className="slides inline-flex max-w-full after:rounded-none justify-self-start overflow-x-auto rounded-md border [--slide:var(--primary)]"
    aria-label={label}
    value={[value]}
    onValueChange={([picked]) => picked && onChange(picked as Value)}
  >
    {options.map(([option, text]) => (
      <Toggle
        key={option}
        value={option}
        className={cn(
          'h-11 shrink-0 px-4 text-sm whitespace-nowrap transition-colors duration-200 not-first:border-l aria-pressed:text-primary-foreground pointer-fine:h-9',
          isBig && 'h-14! px-5 text-base',
        )}
      >
        {text}
      </Toggle>
    ))}
  </ToggleGroup>
);

interface ChipProps {
  isOn?: boolean;
  onClick: () => void;
  children: ReactNode;
  label?: string;
}

export const Chip = ({ isOn = false, onClick, children, label }: ChipProps) => (
  <Button
    variant={isOn ? 'default' : 'outline'}
    size="sm"
    className="font-normal"
    aria-pressed={isOn}
    aria-label={label}
    onClick={onClick}
  >
    {children}
  </Button>
);
