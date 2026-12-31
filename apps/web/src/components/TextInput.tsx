import { type ChangeEvent, type ComponentProps, useEffect, useRef, useState } from 'react';
import { cn } from '../lib/cn.ts';
import { isNumber, readNumber, readPrice } from '../lib/read-number.ts';
import { Input, Textarea } from './ui/input.tsx';

interface TextInputProps extends Omit<ComponentProps<'input'>, 'value' | 'onChange'> {
  value: string;
  onChange: (value: string) => void;
  findProblem?: (text: string) => string | undefined;
  isMultiline?: boolean;
  unit?: string;
}

export function focusUnreadable(form: HTMLFormElement) {
  const fields = [...form.querySelectorAll('input')];
  const unreadable = fields.find(({ validity }) => validity.customError);
  unreadable?.blur();
  unreadable?.focus();
  return !!unreadable;
}

export function TextInput({
  value,
  onChange,
  findProblem,
  isMultiline,
  unit,
  className,
  ...rest
}: TextInputProps) {
  const [text, setText] = useState(value);
  const [wasLeft, setWasLeft] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const hasFocus = useRef(false);
  const lastRead = useRef(value);
  const problem = text === value ? undefined : findProblem?.(text);

  useEffect(() => {
    if (!hasFocus.current) {
      setText(value);
    }
  }, [value]);

  useEffect(() => field.current?.setCustomValidity(problem ?? ''), [problem]);

  const typing = {
    value: text,
    onFocus: () => {
      hasFocus.current = true;

      if (!problem) {
        lastRead.current = text;
      }
    },
    onBlur: () => {
      hasFocus.current = false;
      setWasLeft(true);
    },
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const typed = event.target.value;
      setText(typed);
      onChange(findProblem?.(typed) ? lastRead.current : typed);
    },
  };

  if (isMultiline) {
    return (
      <Textarea {...typing} rows={2} maxLength={rest.maxLength} placeholder={rest.placeholder} />
    );
  }

  const isWrong = wasLeft && !!problem;

  return (
    <>
      <span className="relative block">
        <Input
          type="text"
          autoComplete="off"
          {...rest}
          {...typing}
          ref={field}
          {...(isWrong && { 'aria-invalid': true })}
          className={cn(unit && 'pr-9', className)}
        />
        {unit && (
          <span
            className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-[13px] text-muted-foreground"
            aria-hidden="true"
          >
            {unit}
          </span>
        )}
      </span>
      {isWrong && (
        <span role="alert" className="block text-[13px] text-destructive">
          {problem}
        </span>
      )}
    </>
  );
}

interface NumberInputProps
  extends Omit<TextInputProps, 'value' | 'onChange' | 'isMultiline' | 'findProblem'> {
  value?: number;
  onChange: (value: number | undefined) => void;
  digits?: number;
  isPrice?: boolean;
}

const findNumberProblem = (text: string) =>
  text.trim() && !isNumber(text) ? 'Type a number' : undefined;

export const NumberInput = ({ value, onChange, digits, isPrice, ...rest }: NumberInputProps) => (
  <TextInput
    inputMode="decimal"
    {...rest}
    value={digits && value && value % 1 ? value.toFixed(digits) : String(value ?? '')}
    findProblem={findNumberProblem}
    onChange={text => onChange(isPrice ? readPrice(text) : readNumber(text))}
  />
);
