import type { Item, TryOn } from '../../../../domain/types.ts';
import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { navigate, watchLeaving } from '../../lib/route.ts';
import { getShopLink } from '../../lib/shop-link.ts';
import { useApp } from '../../lib/store.tsx';
import { hasAbility } from '../../lib/words.ts';

interface TryOnActionsProps {
  tried: TryOn;
  items: Item[];
  onRetry: () => void;
  onDeleted: () => void;
  isSending: boolean;
}

export function TryOnActions({ tried, items, onRetry, onDeleted, isSending }: TryOnActionsProps) {
  const { state, submitChange } = useApp();
  if (tried.state === 'working') {
    return null;
  }

  const isReady = tried.state === 'ready';
  const shopLink = getShopLink(tried.product?.url ?? '');

  const wear = async () => {
    const outfit = { ids: items.map(item => item.id), occ: state.wearing?.occ ?? 'casual' };
    const hasLeft = watchLeaving();
    if ((await submitChange('POST', '/api/wear', outfit, 'Wearing')) && !hasLeft()) {
      navigate('today');
    }
  };

  const remove = async () => {
    if (await submitChange('DELETE', `/api/tryon/${tried.id}`, undefined, 'Deleted')) {
      onDeleted();
    }
  };

  return (
    <div className="grid grid-cols-2 gap-2">
      {isReady && <KeepButton tried={tried} />}
      {isReady && shopLink && (
        <Button variant="outline" href={shopLink} target="_blank" rel="noopener noreferrer">
          <Icon name="link" size={18} />
          Open shop
        </Button>
      )}
      {isReady && !tried.product && (
        <Button variant="outline" disabled={items.length < 2 && !state.wearing} onClick={wear}>
          <Icon name="ok" size={18} />
          Wear this
        </Button>
      )}
      {hasAbility(state, 'tryon') && (
        <Button variant={isReady ? 'outline' : 'default'} disabled={isSending} onClick={onRetry}>
          <Icon name="refresh" size={18} />
          Try again
        </Button>
      )}
      <Button variant="outline" onClick={remove}>
        <Icon name="trash" size={18} />
        Delete
      </Button>
    </div>
  );
}

function KeepButton({ tried }: { tried: TryOn }) {
  const { submitChange } = useApp();
  const isKept = !!tried.keep;
  const toggle = () =>
    submitChange('PATCH', `/api/tryon/${tried.id}`, { keep: !isKept }, isKept ? 'Removed' : 'Kept');

  return (
    <Button variant={isKept ? 'default' : 'outline'} aria-pressed={isKept} onClick={toggle}>
      <Icon name={isKept ? 'ok' : 'heart'} size={18} />
      {isKept ? 'Kept' : 'Keep'}
    </Button>
  );
}
