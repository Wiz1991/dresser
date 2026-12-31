import { cn } from '../lib/cn.ts';
import source from './logo.svg?raw';

const rootAttributes = /<svg([^>]*)>/.exec(source)![1];

const getRootAttribute = (name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(rootAttributes)?.[1];

const drawing = source.slice(
  source.indexOf('>', source.indexOf('<svg')) + 1,
  source.lastIndexOf('</svg>'),
);

export function getLogoUrl(ink: string, size: number) {
  const sized = source.replace('<svg', `<svg width="${size}" height="${size}"`);
  return `data:image/svg+xml,${encodeURIComponent(sized.replaceAll('currentColor', ink))}`;
}

interface LogoProps {
  size?: number;
  title?: string;
  className?: string;
}

export const Logo = ({ size = 28, title, className }: LogoProps) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox={getRootAttribute('viewBox')}
    width={size}
    height={size}
    fill={getRootAttribute('fill') ?? 'currentColor'}
    stroke={getRootAttribute('stroke')}
    strokeWidth={getRootAttribute('stroke-width')}
    strokeLinecap={getRootAttribute('stroke-linecap') as 'round'}
    strokeLinejoin={getRootAttribute('stroke-linejoin') as 'round'}
    fillRule={getRootAttribute('fill-rule') as 'evenodd'}
    className={cn('shrink-0', className)}
    role={title ? 'img' : undefined}
    aria-label={title}
    aria-hidden={title ? undefined : true}
    dangerouslySetInnerHTML={{ __html: drawing }}
  />
);

export const LogoWithName = () => (
  <span className="flex h-8 min-w-0 flex-wrap gap-x-2.5 overflow-hidden text-lg/8 font-medium">
    <Logo size={30} className="my-px" />
    Komoda
  </span>
);
