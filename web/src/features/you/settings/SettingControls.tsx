import type { ComponentProps, KeyboardEvent } from 'react';
import { Button } from '../../../components/ui/button.tsx';
import { Input } from '../../../components/ui/input.tsx';
import { ChoiceSelect } from '../../../components/ui/select.tsx';
import { Switch } from '../../../components/ui/switch.tsx';
import { useUnsavedText } from '../../../lib/use-unsaved-text.ts';

interface SettingButtonProps extends ComponentProps<typeof Button> {
  label?: string;
}

export const SettingButton = ({ label, ...rest }: SettingButtonProps) => (
  <Button variant="outline" size="sm" aria-label={label} {...rest} />
);

interface SettingSwitchProps {
  label: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
}

export const SettingSwitch = ({ label, isOn, onChange }: SettingSwitchProps) => (
  <label className="-my-1 flex h-11 cursor-pointer items-center pl-4 pointer-fine:h-9">
    <span className="sr-only">{label}</span>
    <Switch checked={isOn} onCheckedChange={onChange} />
  </label>
);

export const SettingSelect = ({
  label,
  ...props
}: { label: string } & ComponentProps<typeof ChoiceSelect>) => (
  <ChoiceSelect aria-label={label} align="end" className="max-w-[11.5rem] sm:max-w-64" {...props} />
);

interface SettingInputProps extends Omit<ComponentProps<'input'>, 'value'> {
  label: string;
  value: string;
  onSave: (value: string) => Promise<unknown>;
}

export function SettingInput({ label, value, onSave, ...rest }: SettingInputProps) {
  const { text, change, finish, reset } = useUnsavedText(value, onSave);

  const handleKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.currentTarget.blur();
    }
    if (event.key === 'Escape') {
      reset();
    }
  };

  return (
    <Input
      {...rest}
      aria-label={label}
      className="w-44 sm:w-56"
      value={text}
      onChange={event => change(event.target.value)}
      onBlur={finish}
      onKeyDown={handleKey}
    />
  );
}
