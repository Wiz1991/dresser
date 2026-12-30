import type { LegalPages } from '../../../domain/types.ts';

interface PageLinkProps {
  href: string;
  children: string;
}

export const PageLink = ({ href, children }: PageLinkProps) => (
  <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-4">
    {children}
  </a>
);

export const LegalLinks = ({ legal }: { legal: LegalPages }) => (
  <p className="flex justify-center gap-4 text-[13px] text-muted-foreground *:inline-flex *:min-h-11 *:items-center">
    <PageLink href={legal.terms}>Terms of use</PageLink>
    <PageLink href={legal.privacy}>Privacy policy</PageLink>
  </p>
);
