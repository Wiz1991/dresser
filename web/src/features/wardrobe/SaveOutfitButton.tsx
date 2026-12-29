import { useState } from 'react';
import type { Item } from '../../../../domain/types.ts';
import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { IconButton } from '../../components/ui/IconButton.tsx';
import { useApp } from '../../lib/store.tsx';
import { isSameLook } from './looks.ts';
import { NameOutfitSheet } from './NameOutfitSheet.tsx';

interface SaveOutfitButtonProps {
  items: Item[];
  className?: string;
  isIcon?: boolean;
}

export function SaveOutfitButton({ items, className, isIcon }: SaveOutfitButtonProps) {
  const { state } = useApp();
  const [isNaming, setIsNaming] = useState(false);
  const ids = items.map(item => item.id);
  const isSaved = state.outfits.some(outfit => isSameLook(outfit.ids, ids));

  if (state.role === 'tablet' || ids.length < 2) {
    return null;
  }

  const label = isSaved ? 'Saved' : 'Save outfit';
  const save = { className, disabled: isSaved, onClick: () => setIsNaming(true) };

  return (
    <>
      {isIcon ? (
        <IconButton icon={isSaved ? 'ok' : 'heart'} label={label} {...save} />
      ) : (
        <Button variant="outline" {...save}>
          <Icon name={isSaved ? 'ok' : 'heart'} size={18} />
          {label}
        </Button>
      )}
      {isNaming && <NameOutfitSheet items={items} close={() => setIsNaming(false)} />}
    </>
  );
}
