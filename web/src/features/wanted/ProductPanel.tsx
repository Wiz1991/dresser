import { useMemo, useState } from 'react';
import type { Watch, WatchedProduct } from '../../../../domain/types.ts';
import { ShopPicture } from '../../components/RemotePicture.tsx';
import { SidePanel } from '../../components/SidePanel.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { IconButton } from '../../components/ui/IconButton.tsx';
import { Spinner } from '../../components/ui/Spinner.tsx';
import { usePrice } from '../../lib/price.ts';
import { navigate, watchLeaving } from '../../lib/route.ts';
import { getShopLink } from '../../lib/shop-link.ts';
import { useApp } from '../../lib/store.tsx';
import { useBusy } from '../../lib/use-busy.ts';
import { capitalise, hasAbility } from '../../lib/words.ts';
import { openProductTryOn } from '../try-on/try-ons.ts';
import { judgeSizes } from './judge-sizes.ts';
import {
  describeOpened,
  findSavedDeal,
  findWatch,
  type OpenedProduct,
  type ShopProduct,
} from './opened-product.ts';
import { describeAlert, describeSize, PriceAlertSheet, WatchStatus } from './PriceAlerts.tsx';
import { createProductItem, ProductMatches } from './ProductMatches.tsx';
import { SizeSection } from './SizeSection.tsx';
import { useShopCheck } from './use-shop-check.ts';
import { ShopPrice } from './WantedCard.tsx';

interface ProductPanelProps {
  opened: OpenedProduct;
  isWide: boolean;
  onSaved: (watchId: string | undefined) => void;
  close: () => void;
}

export function ProductPanel({ opened, isWide, onSaved, close }: ProductPanelProps) {
  const { state } = useApp();
  const saved = describeOpened(state, opened);
  const watch = findWatch(state, opened);
  const deal = findSavedDeal(state, opened);
  const isSaved = !!(watch ?? deal);
  const check = useShopCheck(saved, !isSaved);
  const { draft } = check;
  const shown = withPage(saved, draft.page);
  const verdict = judgeSizes(draft, state);
  const selected = verdict?.selected;
  const type = draft.type ?? shown.item?.type;
  const { name, item: about } = shown;

  const product = useMemo(
    () =>
      createProductItem({
        type: type ?? 'tee',
        name,
        size: selected?.size ?? shown.size ?? '',
        fit: selected?.fit,
        about,
      }),
    [type, name, selected?.size, selected?.fit, shown.size, about],
  );

  const canTryOn = hasAbility(state, 'tryon') && !!shown.image && !!type;
  const tryOn = () =>
    openProductTryOn({ ...product, url: opened.url, photos: { shop: shown.image } }, deal?.with);

  return (
    <SidePanel
      title={name}
      close={close}
      link={isWide && !isSaved && <IconButton icon="close" label="Close" onClick={close} />}
    >
      <ProductFacts product={shown} isReading={check.progress === 'Reading'} />
      <div className="flex flex-wrap gap-2">
        {!isSaved && <SaveButton url={opened.url} size={selected?.size} onSaved={onSaved} />}
        {canTryOn && (
          <Button variant="outline" size="sm" onClick={tryOn}>
            <Icon name="person" />
            Try on
          </Button>
        )}
        <BoughtButton opened={opened} close={close} />
        {isSaved && <RemoveButton opened={opened} close={close} />}
      </div>
      {watch && <PriceAlertRow watch={watch} />}
      <SizeSection check={check} verdict={verdict} product={product} name={name} />
      {about?.hex && type && <ProductMatches product={product} />}
    </SidePanel>
  );
}

type Page = ReturnType<typeof useShopCheck>['draft']['page'];

function withPage(saved: ShopProduct, page: Page): ShopProduct {
  const { about, name } = page ?? {};
  if (!about) {
    return saved;
  }

  return {
    ...saved,
    name: name || saved.name,
    shop: about.shop,
    image: about.image ?? saved.image,
    item: about.item,
    ...(about.price !== undefined && { price: about.price, currency: about.currency }),
  };
}

function ProductFacts({ product, isReading }: { product: ShopProduct; isReading: boolean }) {
  const { shop, item, price, before, currency, image, url } = product;
  const link = getShopLink(url);

  return (
    <div className="grid grid-cols-[132px_minmax(0,1fr)] gap-4 text-sm">
      <span className="relative block aspect-[4/5] overflow-hidden bg-tile">
        {(image || !isReading) && <ShopPicture id={image} isTile />}
      </span>
      <div className="grid content-start gap-1">
        {price !== undefined && <ShopPrice price={price} before={before} currency={currency} />}
        <p className="text-muted-foreground">{[shop, item?.colour].filter(Boolean).join(', ')}</p>
        {link && (
          <p className="mt-1">
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="hit inline-flex items-center gap-1 underline underline-offset-4"
            >
              Open shop
            </a>
          </p>
        )}
      </div>
    </div>
  );
}

interface SaveButtonProps {
  url: string;
  size?: string;
  onSaved: ProductPanelProps['onSaved'];
}

function SaveButton({ url, size, onSaved }: SaveButtonProps) {
  const { submitChange } = useApp();
  const [isBusy, run] = useBusy();

  const save = async () => {
    const body = { url, ...(size && { size }) };
    const answer = await run(() => submitChange<Watch>('POST', '/api/watches', body, 'Saved'));

    if (answer) {
      onSaved(answer.data?.id);
    }
  };

  return (
    <Button size="sm" disabled={isBusy} onClick={save}>
      Save
    </Button>
  );
}

interface OpenedActionProps {
  opened: OpenedProduct;
  close: () => void;
}

function useRemove({ opened, close }: OpenedActionProps) {
  const { submitChange } = useApp();
  const { watchId, dealId } = opened;

  return async (dealState: 'hidden' | 'bought', text: string) => {
    const removed = watchId
      ? await submitChange('DELETE', `/api/watches/${watchId}`, undefined, text)
      : await submitChange('PATCH', `/api/deals/${dealId}`, { state: dealState }, text);

    if (removed) {
      close();
    }
  };
}

function RemoveButton(props: OpenedActionProps) {
  const remove = useRemove(props);

  return (
    <Button variant="outline" size="sm" onClick={() => remove('hidden', 'Removed')}>
      Remove
    </Button>
  );
}

function BoughtButton(props: OpenedActionProps) {
  const { opened, close } = props;
  const { submitChange } = useApp();
  const [isAdding, run] = useBusy();
  const remove = useRemove(props);

  const addBought = async () => {
    const hasLeft = watchLeaving();

    if (!(await submitChange('POST', '/api/lookup', { text: opened.url }))) {
      return;
    }

    if (opened.watchId || opened.dealId) {
      await remove('bought', 'Bought');
    } else {
      close();
    }

    if (!hasLeft()) {
      navigate('add');
    }
  };

  return (
    <Button variant="outline" size="sm" disabled={isAdding} onClick={() => run(addBought)}>
      {isAdding ? <Spinner label="Adding" /> : 'Bought it'}
    </Button>
  );
}

function PriceAlertRow({ watch }: { watch: WatchedProduct }) {
  const { submitChange } = useApp();
  const formatPrice = usePrice();
  const [isEditing, setIsEditing] = useState(false);
  const isStopped = watch.state !== 'on';
  const readAgain = () =>
    submitChange('PATCH', `/api/watches/${watch.id}`, { state: 'on' }, 'Reading');

  if (isEditing) {
    return <PriceAlertSheet watch={watch} close={() => setIsEditing(false)} />;
  }

  return (
    <div className="flex items-center gap-3 border-t pt-4 text-sm">
      <div className="min-w-0 flex-1">
        <h3 className="font-medium">Price alert</h3>
        <p className="text-[13px] text-muted-foreground">
          {[capitalise(describeAlert(watch, formatPrice)), describeSize(watch)]
            .filter(Boolean)
            .join(', ')}
        </p>
        <p className="text-[13px] text-muted-foreground">
          <WatchStatus watch={watch} />
        </p>
      </div>
      {isStopped && (
        <Button variant="outline" size="sm" onClick={readAgain}>
          Try again
        </Button>
      )}
      <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
        Edit
      </Button>
    </div>
  );
}
