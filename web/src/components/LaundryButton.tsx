import type { Item } from '../../../domain/types.ts';
import { cn } from '../lib/cn.ts';
import { useApp } from '../lib/store.tsx';
import { Button } from './ui/button.tsx';
import { Icon } from './ui/Icon.tsx';

interface LaundryButtonProps {
  item: Item;
  outing?: string;
  className?: string;
  size?: 'sm' | 'default';
  onSent?: () => void;
}

export function LaundryButton({
  item,
  outing,
  className,
  size = 'sm',
  onSent,
}: LaundryButtonProps) {
  const { submitChange } = useApp();

  const send = () => {
    submitChange('POST', '/api/piece', { id: item.id, to: 'basket', outing }, 'In laundry');
    onSent?.();
  };

  return (
    <Button
      variant="outline"
      size={size}
      className={cn('gap-1.5 font-normal', className)}
      aria-label={`${item.name}: laundry`}
      onClick={send}
    >
      <Icon name="basket" size={16} />
      Laundry
    </Button>
  );
}
