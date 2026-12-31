import { useEffect, useRef, useState } from 'react';
import type { Session } from '../../app/use-session.ts';
import { Drawing } from '../../components/Drawing.tsx';
import { LegalLinks } from '../../components/LegalLinks.tsx';
import { Logo } from '../../components/Logo.tsx';
import { Button } from '../../components/ui/button.tsx';
import { api } from '../../lib/api.ts';
import { CodePad } from '../wall/CodePad.tsx';
import { EmailSignIn } from './EmailSignIn.tsx';
import { GoogleButton } from './GoogleButton.tsx';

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
  const { google, email, owner } = session;

  if (email && owner) {
    return <EmailSignIn session={session} setError={setError} onSignedIn={onSignedIn} />;
  }

  return google && owner ? <GoogleButton setError={setError} /> : <MissingSetup hasOwner={owner} />;
}

const MissingSetup = ({ hasOwner }: { hasOwner: boolean }) => (
  <p className="text-sm">{hasOwner ? 'Google sign-in isn’t set up' : 'OWNER_EMAIL is not set'}</p>
);
