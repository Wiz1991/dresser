import { getPieces } from '../../../../domain/outfits/outfit.ts';
import { Button } from '../../components/ui/button.tsx';
import { DropdownMenuItem, MoreMenu } from '../../components/ui/dropdown-menu.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { openTryOn } from '../../lib/route.ts';
import { useApp } from '../../lib/store.tsx';
import { hasAbility } from '../../lib/words.ts';
import { EDGE_MENU_BUTTON } from '../planning/control-classes.ts';
import { SaveOutfitButton } from '../wardrobe/SaveOutfitButton.tsx';
import type { Today } from './use-today.ts';

/** With an outfit to put on, or once somebody is outside. */
export const hasOutfitButtons = ({ view, outfit, outside }: Today) =>
  view === 'suggestion' ? !!outfit : !!outside;

/** The main buttons: put on what is shown, or come home. */
export const OutfitButtons = ({ today }: { today: Today }) =>
  today.view === 'suggestion' ? (
    <>
      <Button key="other" variant="outline" className="flex-1" onClick={today.takeAnother}>
        <Icon name="refresh" />
        Different outfit
      </Button>
      <Button className="flex-1" onClick={today.wear}>
        <Icon name="ok" />
        Wear this
      </Button>
    </>
  ) : (
    <>
      <Button key="back" className="flex-1" onClick={() => today.openBackHome(today.outside!)}>
        <Icon name="house" />
        Back home
      </Button>
      {today.view === 'worn' && <WornMenu onCancel={today.cancelWearing} />}
    </>
  );

const WornMenu = ({ onCancel }: { onCancel: () => void }) => (
  <MoreMenu className={EDGE_MENU_BUTTON}>
    <DropdownMenuItem onClick={onCancel}>Not wearing this</DropdownMenuItem>
  </MoreMenu>
);

const listPieces = ({ worn, outfit }: Today) => (outfit ? getPieces(outfit) : worn);

export const hasPieces = (today: Today) => listPieces(today).length > 0;

/** What else can be done with the outfit that is shown. */
export function OutfitTools({ today }: { today: Today }) {
  const { state: state } = useApp();
  const items = listPieces(today);
  return (
    <div className="flex gap-2 *:flex-1">
      {hasAbility(state, 'tryon') && (
        <Button variant="outline" href={openTryOn(items)}>
          <Icon name="person" size={18} />
          Try on
        </Button>
      )}
      <SaveOutfitButton key={items.map(item => item.id).join()} items={items} />
    </div>
  );
}
