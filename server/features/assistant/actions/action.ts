import type { Stain } from '../../../../domain/laundry/stains.ts';

export type AssistantAction =
  | {
      do: 'wear';
      home?: boolean;
      style?: string;
      more?: boolean;
    }
  | { do: 'put'; to: 'again' | 'worn' | 'basket' | 'washing' | 'clean' }
  | { do: 'away'; to: 'away' | 'repair' | 'ready' }
  | { do: 'delete' }
  | { do: 'with'; style?: string }
  | {
      do: 'set';
      home?: boolean;
      fits?: Fits;
      name?: string;
      size?: string;
      note?: string;
      tag?: string;
      untag?: string;
      stain?: Stain | 'none';
      call?: string;
      uncall?: string;
      look?: string;
      style?: string;
    };

export type Fits = 'good' | 'snug' | 'small' | 'loose' | 'big';

export type ActionOfKind<Kind extends AssistantAction['do']> = Extract<
  AssistantAction,
  { do: Kind }
>;
