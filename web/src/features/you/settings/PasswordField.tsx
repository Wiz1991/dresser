import { Field } from '../../../components/ui/field.tsx';
import { Input } from '../../../components/ui/input.tsx';

interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  isNew?: boolean;
}

export const PasswordField = ({ label, value, onChange, isNew }: PasswordFieldProps) => (
  <Field label={label} hint={isNew && 'At least 8 characters'}>
    <Input
      className="h-11"
      type="password"
      value={value}
      onChange={event => onChange(event.target.value)}
      autoComplete={isNew ? 'new-password' : 'current-password'}
      minLength={isNew ? 8 : undefined}
      required
    />
  </Field>
);
