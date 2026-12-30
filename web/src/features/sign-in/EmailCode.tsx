import { Turnstile } from '@marsidev/react-turnstile';
import { type FormEvent, useState } from 'react';
import { Button } from '../../components/ui/button.tsx';
import { Field } from '../../components/ui/field.tsx';
import { Input } from '../../components/ui/input.tsx';
import { api } from '../../lib/api.ts';

interface EmailCodeProps {
  title: string;
  email: string;
  setEmail: (email: string) => void;
  botCheck?: string;
  isForAnybody: boolean;
  setError: (message: string) => void;
  onSignedIn: () => void;
  onBack: () => void;
}

export function EmailCode({
  title,
  email,
  setEmail,
  botCheck,
  isForAnybody,
  setError,
  onSignedIn,
  onBack,
}: EmailCodeProps) {
  const [isSent, setIsSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [person, setPerson] = useState('');
  const [round, setRound] = useState(0);
  const [isBusy, setIsBusy] = useState(false);

  const send = async (event: FormEvent, work: () => Promise<unknown>, onDone: () => void) => {
    event.preventDefault();
    setIsBusy(true);
    setError('');

    try {
      await work();
      onDone();
    } catch (problem) {
      setError((problem as Error).message);
    }

    setIsBusy(false);
  };

  const askCode = (event: FormEvent) => {
    setPerson('');
    setRound(round + 1);

    return send(
      event,
      () => api('POST', '/api/email/code', { email, ...(person && { person }) }),
      () => setIsSent(true),
    );
  };

  const savePassword = (event: FormEvent) =>
    send(event, () => api('POST', '/api/email/account', { email, code, password }), onSignedIn);

  const askAgain = () => {
    setIsSent(false);
    setCode('');
    setError('');
  };

  return (
    <>
      <h2 className="text-base font-medium">{title}</h2>
      {isSent ? (
        <form className="grid gap-4" onSubmit={savePassword}>
          <p className="text-sm [overflow-wrap:anywhere]" role="status">
            {isForAnybody
              ? `We sent a code to ${email}.`
              : `If ${email} is on the list here, it gets a code now.`}
          </p>
          <input type="hidden" autoComplete="username" value={email} readOnly />
          <Field label="Code">
            <Input
              className="h-11"
              value={code}
              onChange={event => setCode(event.target.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              autoFocus
              required
            />
          </Field>
          <Field label="New password" hint="At least 8 characters">
            <Input
              className="h-11"
              type="password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
            />
          </Field>
          <Button type="submit" size="lg" className="h-12!" disabled={isBusy}>
            Continue
          </Button>
        </form>
      ) : (
        <form className="grid gap-4" onSubmit={askCode}>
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
          {botCheck && (
            <Turnstile
              key={round}
              siteKey={botCheck}
              options={{ appearance: 'interaction-only', size: 'flexible' }}
              onSuccess={setPerson}
              onExpire={() => setPerson('')}
              onError={() => setError('The check for bots didn’t load. Try again.')}
            />
          )}
          <Button
            type="submit"
            size="lg"
            className="h-12!"
            disabled={isBusy || (!!botCheck && !person)}
          >
            Send code
          </Button>
        </form>
      )}
      <div className="flex flex-wrap justify-between gap-x-4">
        <Button variant="ghost" className="-mx-5 text-[15px] font-normal" onClick={onBack}>
          Back
        </Button>
        {isSent && (
          <Button variant="ghost" className="-mx-5 text-[15px] font-normal" onClick={askAgain}>
            New code
          </Button>
        )}
      </div>
    </>
  );
}
