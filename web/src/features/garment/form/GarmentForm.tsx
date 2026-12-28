import { type ReactNode, useEffect, useState } from 'react';
import { getWarmth } from '../../../../../domain/clothes/cloth.ts';
import { OCCASION_INFO, OCCASIONS } from '../../../../../domain/clothes/occasions.ts';
import { getStyles } from '../../../../../domain/outfits/style-match.ts';
import {
  type Item,
  type Occasion,
  type Pattern,
  type Texture,
} from '../../../../../domain/types.ts';
import { Folded } from '../../../components/ui/collapsible.tsx';
import { Field, ToggleRow } from '../../../components/ui/field.tsx';
import { SegmentedControl } from '../../../components/ui/SegmentedControl.tsx';
import { ChoiceSelect } from '../../../components/ui/select.tsx';
import { AfterWearingLine, CareFields } from './CareFields.tsx';
import { FIELD_GRID, FormLine } from './FormField.tsx';
import { MainFields } from './MainFields.tsx';
import { OptionButton } from './OptionButton.tsx';
import { OtherFields } from './OtherFields.tsx';
import {
  type GarmentFormOptions,
  type GarmentFormState,
  useGarmentForm,
} from './use-garment-form.ts';

const PATTERNS: [Pattern, string][] = [
  ['plain', 'Plain'],
  ['stripe', 'Stripe'],
  ['check', 'Check'],
  ['print', 'Print'],
  ['colourblock', 'Colour block'],
];

const TEXTURES: [Texture, string][] = [
  ['jersey', 'Jersey'],
  ['rib', 'Rib'],
  ['cable', 'Cable knit'],
  ['waffle', 'Waffle'],
  ['knit', 'Smooth knit'],
  ['cord', 'Corduroy'],
  ['twill', 'Twill'],
  ['denim', 'Denim'],
  ['oxford', 'Oxford'],
  ['melange', 'Marl or melange'],
  ['fleece', 'Fleece'],
  ['leather', 'Leather'],
  ['satin', 'Satin'],
  ['linen', 'Linen'],
];

const USES = [
  ['rain', 'Rainproof'],
  ['sport', 'Sport'],
  ['home', 'Home only'],
] as const;

const StyleFields = ({ form }: { form: GarmentFormState }) => (
  <div className="grid gap-2 border-t pt-5">
    <div className={FIELD_GRID}>
      <Field label="Pattern">
        <ChoiceSelect
          value={form.item.pattern}
          onChange={pattern => form.change({ pattern: pattern as Pattern })}
          options={PATTERNS}
        />
      </Field>
      <Field label="Fabric">
        <ChoiceSelect
          value={form.item.texture}
          onChange={texture => form.change({ texture: texture as Texture })}
          options={TEXTURES}
        />
      </Field>
    </div>
    <StylePicker form={form} />
    <WarmthLine form={form} />
    <div>
      {USES.map(([use, text]) => (
        <ToggleRow
          key={use}
          isOn={!!form.item[use]}
          onChange={isOn => form.change({ [use]: isOn })}
        >
          <span className="text-sm font-normal">{text}</span>
        </ToggleRow>
      ))}
    </div>
  </div>
);

function StylePicker({ form: { item, change } }: { form: GarmentFormState }) {
  const styles = item.styles?.length ? item.styles : getStyles(item);

  const toggle = (style: Occasion) => {
    const isOn = (other: Occasion) =>
      other === style ? !styles.includes(style) : styles.includes(other);

    change({ styles: OCCASIONS.filter(isOn) });
  };

  return (
    <div className="grid gap-1.5" role="group" aria-label="Styles">
      <span className="text-sm font-medium">Styles</span>
      <div className="flex flex-wrap gap-2">
        {OCCASIONS.map(style => (
          <OptionButton key={style} isOn={styles.includes(style)} onClick={() => toggle(style)}>
            {OCCASION_INFO[style].label}
          </OptionButton>
        ))}
      </div>
    </div>
  );
}

type WarmthChoice = 'light' | 'usual' | 'warm';

const WARMTH_FACTORS = { light: 0.7, warm: 1.35 };

const getUsualWarmth = (item: Item) => getWarmth({ ...item, warm: undefined });

function compareWarmth(item: Item): WarmthChoice {
  const usual = getUsualWarmth(item);

  if (item.warm === undefined) {
    return 'usual';
  }
  if (item.warm < usual * 0.9) {
    return 'light';
  }

  return item.warm > usual * 1.1 ? 'warm' : 'usual';
}

function WarmthLine({ form: { item, change } }: { form: GarmentFormState }) {
  const save = (choice: WarmthChoice) => {
    if (choice === 'usual') {
      change({ warm: undefined });
      return;
    }

    const warm = Math.round(getUsualWarmth(item) * WARMTH_FACTORS[choice] * 100) / 100;
    change({ warm });
  };

  return (
    <FormLine label="Warmth">
      <SegmentedControl
        label="Warmth"
        value={compareWarmth(item)}
        onChange={save}
        options={[
          ['light', 'Lighter'],
          ['usual', 'Usual'],
          ['warm', 'Warmer'],
        ]}
      />
    </FormLine>
  );
}

const FOLDED_FIELDS = [
  'care',
  'code',
  'after',
  'f',
  'warm',
  'pattern',
  'texture',
  'bought',
  'store',
  'url',
  'notes',
  'tags',
];

function useFold({ needsCheck }: GarmentFormState) {
  const hiddenDoubts = FOLDED_FIELDS.filter(needsCheck).join();
  const [isOpen, setIsOpen] = useState(!!hiddenDoubts);

  useEffect(() => {
    if (hiddenDoubts) {
      setIsOpen(true);
    }
  }, [hiddenDoubts]);

  return [isOpen, setIsOpen] as const;
}

interface GarmentFormProps extends GarmentFormOptions {
  sizes?: string[];
  extra?: ReactNode;
  hasOwnPage?: boolean;
}

export function GarmentForm({ sizes, extra, hasOwnPage, ...options }: GarmentFormProps) {
  const form = useGarmentForm(options);
  const [isOpen, setIsOpen] = useFold(form);

  return (
    <div className="grid gap-2">
      <MainFields form={form} sizes={sizes} extra={extra} />
      <Folded title="More" open={isOpen} onOpenChange={setIsOpen} className="gap-5 px-px pb-6">
        <div className="grid gap-2">
          <CareFields form={form} />
          {!hasOwnPage && <AfterWearingLine form={form} />}
        </div>
        <StyleFields form={form} />
        <OtherFields form={form} hasOwnPage={hasOwnPage} />
      </Folded>
    </div>
  );
}
