import { useState } from 'react';
import { Button } from '../../components/ui/button.tsx';
import { Field } from '../../components/ui/field.tsx';
import { Input } from '../../components/ui/input.tsx';
import { completeLink, looksLikeLink } from '../../lib/shop-link.ts';

interface LinkFormProps {
  isQuiet: boolean;
  onOpen: (url: string) => void;
}

export function LinkForm({ isQuiet, onOpen }: LinkFormProps) {
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');

  const open = () => {
    if (!looksLikeLink(typed)) {
      setError('Paste a product link');
      return;
    }

    setTyped('');
    onOpen(completeLink(typed));
  };

  return (
    <form
      noValidate
      aria-label="Add from a shop"
      className="grid gap-2"
      onSubmit={event => {
        event.preventDefault();
        open();
      }}
    >
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field label="Add from a shop">
            <Input
              type="url"
              inputMode="url"
              autoComplete="off"
              value={typed}
              placeholder="Paste product link"
              maxLength={2000}
              onChange={event => {
                setTyped(event.target.value);
                setError('');
              }}
            />
          </Field>
        </div>
        <Button type="submit" size="sm" variant={isQuiet ? 'outline' : 'default'}>
          Look up
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
