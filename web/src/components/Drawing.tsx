import { cn } from '../lib/cn.ts';

const urls = import.meta.glob<string>('./drawings/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

export type DrawingName =
  | 'empty'
  | 'folded'
  | 'all-worn'
  | 'hangers'
  | 'searched'
  | 'missing'
  | 'suitcase'
  | 'parcels'
  | 'mirror'
  | 'broken'
  | 'full';

interface DrawingProps {
  name: DrawingName;
  className?: string;
}

export const Drawing = ({ name, className }: DrawingProps) => (
  <img
    src={urls[`./drawings/${name}.webp`]}
    alt=""
    width={292}
    height={274}
    draggable={false}
    className={cn('h-auto w-56 max-w-full select-none', className)}
  />
);
