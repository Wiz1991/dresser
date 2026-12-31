import type { ReactNode } from 'react';
import { cn } from '../../../lib/cn.ts';
import { type ShotKind } from '../photo-queue/queue-types.ts';

const TEE = 'M43 24 25 32 10 54l15 10 8-9v49h54V55l8 9 15-10-15-22-18-8';

const COLLAR = 'M43 24c3 14 31 14 34 0';
const HANGER = 'M44 28 60 18l16 10M60 18v-4c6-2 6-10 0-10-3 0-5 2-5 5';

const WEAVE = [30, 45, 60, 75, 90]
  .map(top => `M22 ${top}l9.500-9 9.500 9 9.500-9 9.500 9 9.500-9 9.500 9 9.500-9 9.500 9`)
  .join('');

const DRAWINGS: Record<ShotKind, ReactNode> = {
  front: (
    <>
      <path d={TEE} />
      <path d={COLLAR} />
      <g transform="translate(130)">
        <path d={TEE} />
        <path d={COLLAR} />
        <path d={HANGER} />
      </g>
    </>
  ),
  back: (
    <>
      <path d={TEE} />
      <path d="M43 24c6 5 28 5 34 0" />
    </>
  ),
  texture: <path d={WEAVE} />,
  label: (
    <>
      <path d="M34 20h52v80H34z" />
      <path d="M44 34h32M44 44h32M44 54h20" />
      <path d="m45 71 3 13h16l3-13M45 73q5.500 4 11 0t11 0" />
    </>
  ),
};

interface ShotOutlineProps {
  kind: ShotKind;
  className: string;
  isSmall?: boolean;
}

export const ShotOutline = ({ kind, className, isSmall }: ShotOutlineProps) => (
  <svg
    viewBox={kind === 'front' && !isSmall ? '0 0 250 120' : '0 0 120 120'}
    className={cn('text-neutral-400', className, kind === 'front' && !isSmall && 'w-4/5 max-w-72')}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinejoin="round"
    strokeLinecap="round"
    aria-hidden="true"
  >
    {DRAWINGS[kind]}
  </svg>
);
