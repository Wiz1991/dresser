import type { ReactNode } from 'react';

export const FIELD_GRID = 'grid grid-cols-2 gap-x-3 gap-y-4';

export const FormLine = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex min-h-11 items-center justify-between gap-4 text-sm">
    <span className="flex items-baseline gap-2">{label}</span>
    {children}
  </div>
);
