import type { ReactNode } from 'react';
import { Icon } from '../../components/ui/Icon.tsx';
import { cn } from '../../lib/cn.ts';

interface NextRowProps {
  words: ReactNode;
  picture?: ReactNode;
  children?: ReactNode;
}

export const NextRow = ({ words, picture, children }: NextRowProps) => (
  <div className="grid gap-3">
    <div className="flex items-center justify-between gap-3">
      <div className="text-[15px] leading-[22px]">{words}</div>
      {picture}
    </div>
    {children && <div className="grid">{children}</div>}
  </div>
);

interface QuietRowProps {
  href: string;
  name: string;
  line: string;
}

export const QuietRow = ({ href, name, line }: QuietRowProps) => (
  <li>
    <a href={href} className="group block press-row py-4 no-underline">
      <NextRow
        words={
          <>
            <NextLinkName>{name}</NextLinkName>
            <span className="text-muted-foreground">{line}</span>
          </>
        }
      />
    </a>
  </li>
);

export const NEXT_NAME = 'flex items-center gap-1 text-base font-medium';

export const NextLinkName = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <span className={cn(NEXT_NAME, 'underline-offset-4', className, 'group-hover:underline')}>
    {children}
    <Icon name="next" size={16} />
  </span>
);
