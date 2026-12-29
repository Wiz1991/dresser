import { type FormEvent, type ReactNode, useState } from 'react';
import type { Session } from '../../app/use-session.ts';
import { PageLink } from '../../components/LegalLinks.tsx';
import { Logo } from '../../components/Logo.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Checkbox } from '../../components/ui/checkbox.tsx';
import { api } from '../../lib/api.ts';

interface TickProps {
  isTicked: boolean;
  onChange: (isTicked: boolean) => void;
  children: ReactNode;
}

const Tick = ({ isTicked, onChange, children }: TickProps) => (
  <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
    <Checkbox className="size-5" checked={isTicked} onCheckedChange={onChange} />
    <span>{children}</span>
  </label>
);

interface AgreementScreenProps {
  legal: Session['legal'];
  onAgreed: () => void;
}

export function AgreementScreen({ legal, onAgreed }: AgreementScreenProps) {
  const [isAdult, setIsAdult] = useState(false);
  const [hasAgreed, setHasAgreed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async (work: () => Promise<unknown>) => {
    setIsBusy(true);
    setError('');

    try {
      await work();
      onAgreed();
    } catch (problem) {
      setError((problem as Error).message);
      setIsBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(() => api('POST', '/api/agreement', { adult: isAdult, terms: hasAgreed }));
  };

  if (!legal) {
    return null;
  }

  return (
    <main className="mx-auto w-full max-w-[372px] px-4 pt-[16vh] pb-10">
      <h1 className="mb-7 flex items-center gap-3 text-xl font-medium">
        <Logo size={32} />
        Create your account
      </h1>
      <form className="grid gap-4" onSubmit={submit}>
        <div>
          <Tick isTicked={isAdult} onChange={setIsAdult}>
            I am 18 or older
          </Tick>
          <Tick isTicked={hasAgreed} onChange={setHasAgreed}>
            I agree to the <PageLink href={legal.terms}>terms of use</PageLink>
          </Tick>
        </div>
        <p className="text-sm text-muted-foreground">
          The <PageLink href={legal.privacy}>privacy policy</PageLink> says how your data is used.
        </p>
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <Button
          type="submit"
          size="lg"
          className="h-12!"
          disabled={isBusy || !isAdult || !hasAgreed}
        >
          Create account
        </Button>
        <Button
          variant="ghost"
          className="justify-self-center text-[15px] font-normal text-muted-foreground"
          disabled={isBusy}
          onClick={() => send(() => api('DELETE', '/api/agreement'))}
        >
          Cancel
        </Button>
      </form>
    </main>
  );
}
