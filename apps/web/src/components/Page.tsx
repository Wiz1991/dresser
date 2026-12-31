import type { ReactNode } from 'react';

export const Page = ({ children }: { children: ReactNode }) => (
  <div className="mx-auto max-w-[1440px] px-4 pt-4 pb-16 lg:px-8 lg:pt-5">{children}</div>
);
