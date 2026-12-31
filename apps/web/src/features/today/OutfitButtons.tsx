import { Button } from '../../components/ui/button.tsx';
import { DropdownMenuItem, MoreMenu } from '../../components/ui/dropdown-menu.tsx';
import { Icon } from '../../components/ui/Icon.tsx';
import { EDGE_MENU_BUTTON } from '../planning/control-classes.ts';
import type { Today } from './use-today.ts';

export const hasOutfitButtons = ({ view, outfit, outside }: Today) =>
  view === 'suggestion' ? !!outfit : !!outside;

export const OutfitButtons = ({ today }: { today: Today }) =>
  today.view === 'suggestion' ? (
    <>
      <Button
        key="other"
        variant="outline"
        className="flex-1 max-[19rem]:min-w-fit"
        onClick={today.takeAnother}
      >
        <Icon name="refresh" />
        Different outfit
      </Button>
      <Button className="flex-1 max-[19rem]:min-w-fit" onClick={today.wear}>
        <Icon name="ok" />
        Wear this
      </Button>
    </>
  ) : (
    <>
      <Button
        key="back"
        className="flex-1 max-[19rem]:min-w-fit"
        onClick={() => today.openBackHome(today.outside!)}
      >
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
