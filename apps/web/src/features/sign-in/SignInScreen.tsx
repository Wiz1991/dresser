import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { Session } from '../../app/use-session.ts';
import { type Profile } from '../../app/use-session.ts';
import { Drawing } from '../../components/Drawing.tsx';
import { LegalLinks } from '../../components/LegalLinks.tsx';
import { Logo } from '../../components/Logo.tsx';
import { Button } from '../../components/ui/button.tsx';
import { Field } from '../../components/ui/field.tsx';
import { Input } from '../../components/ui/input.tsx';
import { Spinner } from '../../components/ui/Spinner.tsx';
import { api } from '../../lib/api.ts';
import { wasSomebodyElse } from '../../lib/signed-in-person.ts';
import { CodePad } from '../wall/CodePad.tsx';
import { EmailSignIn } from './EmailSignIn.tsx';
import { GoogleButton } from './GoogleButton.tsx';

interface PasswordFormProps {
  isNew: boolean;
  setError: (message: string) => void;
  onSignedIn: () => void;
}

function PasswordForm({ isNew, setError, onSignedIn }: PasswordFormProps) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setIsBusy(true);
    setError('');

    try {
      await api('POST', isNew ? '/api/setup' : '/api/sign-in', { name, password });
      onSignedIn();
    } catch (problem) {
      setError((problem as Error).message);
      setIsBusy(false);
    }
  };

  return (
    <form className="grid gap-4" onSubmit={submit}>
      {isNew && <h2 className="text-base font-medium">Create your account</h2>}
      <Field label="Name">
        <Input
          className="h-11"
          value={name}
          onChange={event => setName(event.target.value)}
          autoComplete="username"
          autoCapitalize={isNew ? 'words' : 'none'}
          spellCheck={false}
          maxLength={200}
          required
        />
      </Field>
      <Field label="Password" hint={isNew && 'At least 8 characters'}>
        <Input
          className="h-11"
          type="password"
          value={password}
          onChange={event => setPassword(event.target.value)}
          autoComplete={isNew ? 'new-password' : 'current-password'}
          minLength={isNew ? 8 : undefined}
          required
        />
      </Field>
      <Button type="submit" size="lg" className="h-12!" disabled={isBusy}>
        {isNew ? 'Create account' : 'Sign in'}
      </Button>
    </form>
  );
}

interface ProfilePickerProps {
  profiles: Profile[];
  setError: (message: string) => void;
  onSignedIn: () => void;
}

function ProfilePicker({ profiles, setError, onSignedIn }: ProfilePickerProps) {
  const [isBusy, setIsBusy] = useState(false);

  const enter = async (id: string) => {
    setIsBusy(true);
    setError('');

    try {
      await api('POST', `/api/profiles/${id}`);
      onSignedIn();
    } catch (problem) {
      setError((problem as Error).message);
      setIsBusy(false);
    }
  };

  const [onlyOne] = useState(() =>
    profiles.length === 1 && !wasSomebodyElse(profiles[0].id) ? profiles[0].id : undefined,
  );

  useEffect(() => {
    if (onlyOne) {
      enter(onlyOne);
    }
  }, [onlyOne]);

  if (onlyOne && isBusy) {
    return <Spinner />;
  }

  return (
    <div className="grid gap-2" role="group" aria-label="Who are you?">
      {profiles.map(({ id, name }) => (
        <Button
          key={id}
          variant="outline"
          size="lg"
          className="h-14! text-base"
          disabled={isBusy}
          onClick={() => enter(id)}
        >
          <span dir="auto" className="truncate">
            {name}
          </span>
        </Button>
      ))}
    </div>
  );
}

const REASONS: Record<string, string> = {
  not_allowed: 'This email address isn’t on the list. Ask the server’s owner to add it',
  access_denied: '',
  INVALID_TOKEN: 'This link no longer works',
};

function readReason() {
  const code = new URLSearchParams(location.search).get('error');
  return code ? (REASONS[code] ?? 'Couldn’t sign in. Try again') : '';
}

const readScannedCode = () => /^#tablet-(\d{6})$/.exec(location.hash)?.[1] ?? '';

function useScannedCode() {
  const code = useRef(readScannedCode()).current;

  useEffect(() => {
    if (location.search || code) {
      history.replaceState(null, '', location.pathname + (code ? '#wall' : location.hash));
    }
  }, []);

  return code;
}

interface SignInScreenProps {
  session: Session;
  onSignedIn: () => void;
}

export function SignInScreen({ session, onSignedIn }: SignInScreenProps) {
  const scannedCode = useScannedCode();
  const [isTablet, setIsTablet] = useState(() => /^#(wall|tablet)/.test(location.hash));
  const [error, setError] = useState(readReason);

  const pairTablet = async (code: string) => {
    try {
      await api('POST', '/api/tablets/pair', { code });
      onSignedIn();
    } catch (problem) {
      return (problem as Error).message;
    }
  };

  const switchButton = (
    <Button
      variant="ghost"
      className="justify-self-center text-[15px] font-normal text-muted-foreground"
      onClick={() => {
        setIsTablet(!isTablet);
        setError('');
      }}
    >
      {isTablet ? 'Back' : 'Use as tablet'}
    </Button>
  );

  if (isTablet) {
    return (
      <main className="grid min-h-dvh place-items-center px-4 py-8">
        <h1 className="sr-only">Komoda</h1>
        <CodePad start={scannedCode} onSubmit={pairTablet}>
          {switchButton}
        </CodePad>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[372px] px-4 pt-[8vh] pb-10">
      <Drawing name="full" className="mx-auto mb-8 w-64" />
      <h1 className="mb-7 flex items-center gap-3 text-xl font-medium">
        <Logo size={32} />
        Komoda
      </h1>
      <div className="grid gap-4">
        <WayIn session={session} setError={setError} onSignedIn={onSignedIn} />
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        {switchButton}
        {session.legal && <LegalLinks legal={session.legal} />}
      </div>
    </main>
  );
}

interface WayInProps extends SignInScreenProps {
  setError: (message: string) => void;
}

function WayIn({ session, setError, onSignedIn }: WayInProps) {
  const { way, refused, profiles = [], isNew, hasPassword, google, email, owner } = session;
  if (refused) {
    return <p className="text-sm">{refused}</p>;
  }
  if (way === 'none') {
    return <ProfilePicker profiles={profiles} setError={setError} onSignedIn={onSignedIn} />;
  }

  if (way === 'password') {
    return (
      <>
        <PasswordForm isNew={!!isNew} setError={setError} onSignedIn={onSignedIn} />
        {!isNew && !hasPassword && (
          <OnTheServer text="For your first password" command="new-password" />
        )}
      </>
    );
  }

  if (email && owner) {
    return <EmailSignIn session={session} setError={setError} onSignedIn={onSignedIn} />;
  }

  return google && owner ? <GoogleButton setError={setError} /> : <MissingSetup hasOwner={owner} />;
}

const OnTheServer = ({ text, command }: { text: string; command: string }) => (
  <p className="text-sm text-muted-foreground">
    {text}, on the server:
    <code className="mt-1 block [overflow-wrap:anywhere] text-foreground">
      docker compose exec dresser node server/{command}.ts
    </code>
  </p>
);

function MissingSetup({ hasOwner }: { hasOwner: boolean }) {
  if (!hasOwner) {
    return (
      <div className="grid gap-2 text-sm">
        <p>OWNER_EMAIL is not set</p>
      </div>
    );
  }

  return (
    <div className="grid gap-2 text-sm">
      <p>Google sign-in isn’t set up</p>
      <OnTheServer text="For a sign-in link" command="sign-in" />
    </div>
  );
}
