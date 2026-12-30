import { type FormEvent, useState } from 'react';
import type { Session } from '../../app/use-session.ts';
import { Button } from '../../components/ui/button.tsx';
import { Field } from '../../components/ui/field.tsx';
import { Input } from '../../components/ui/input.tsx';
import { api } from '../../lib/api.ts';
import { EmailCode } from './EmailCode.tsx';
import { GoogleButton } from './GoogleButton.tsx';

interface EmailSignInProps {
  session: Session;
  setError: (message: string) => void;
  onSignedIn: () => void;
}

export function EmailSignIn({ session, setError, onSignedIn }: EmailSignInProps) {
  const [codeFor, setCodeFor] = useState<'sign-up' | 'new-password' | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const openCode = (purpose: typeof codeFor) => {
    setCodeFor(purpose);
    setError('');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setIsBusy(true);
    setError('');

    try {
      await api('POST', '/api/email/sign-in', { email, password });
      onSignedIn();
    } catch (problem) {
      setError((problem as Error).message);
      setIsBusy(false);
    }
  };

  if (codeFor) {
    return (
      <EmailCode
        title={codeFor === 'sign-up' ? 'Create account' : 'New password'}
        email={email}
        setEmail={setEmail}
        botCheck={session.botCheck}
        isForAnybody={!!session.canSignUp}
        setError={setError}
        onSignedIn={onSignedIn}
        onBack={() => openCode(null)}
      />
    );
  }

  return (
    <>
      {session.google && (
        <>
          <GoogleButton variant="outline" setError={setError} />
          <p className="flex items-center gap-3 text-[13px] text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
            or
          </p>
        </>
      )}
      <form className="grid gap-4" onSubmit={submit}>
        <Field label="Email">
          <Input
            className="h-11"
            type="email"
            value={email}
            onChange={event => setEmail(event.target.value)}
            autoComplete="username"
            maxLength={200}
            required
          />
        </Field>
        <Field label="Password">
          <Input
            className="h-11"
            type="password"
            value={password}
            onChange={event => setPassword(event.target.value)}
            autoComplete="current-password"
            maxLength={200}
            required
          />
        </Field>
        <Button type="submit" size="lg" className="h-12!" disabled={isBusy}>
          Sign in
        </Button>
      </form>
      <div className="flex flex-wrap justify-between gap-x-4">
        <Button
          variant="ghost"
          className="-mx-5 text-[15px] font-normal"
          onClick={() => openCode('new-password')}
        >
          Forgot password
        </Button>
        {session.canSignUp && (
          <Button
            variant="ghost"
            className="-mx-5 text-[15px] font-normal"
            onClick={() => openCode('sign-up')}
          >
            Create account
          </Button>
        )}
      </div>
    </>
  );
}
