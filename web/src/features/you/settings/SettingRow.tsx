import type { ReactNode } from 'react';

interface SettingRowProps {
  icon?: ReactNode;
  title: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
}

export const SettingRow = ({ icon, title, note, children }: SettingRowProps) => (
  <div className="flex min-h-15 flex-wrap items-center gap-x-4 gap-y-2 py-2">
    {icon && <span className="grid w-6 shrink-0 place-items-center">{icon}</span>}
    <div className="flex-1 basis-18">
      <h3 className="text-sm font-normal">{title}</h3>
      {note && <p className="text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{note}</p>}
    </div>
    {children && <div className="flex max-w-full shrink-0 items-center gap-2">{children}</div>}
  </div>
);

export const SettingRows = ({ children }: { children: ReactNode }) => (
  <div className="divide-y border-y empty:hidden">{children}</div>
);
