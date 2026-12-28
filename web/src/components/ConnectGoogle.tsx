import { type ComponentProps, useState } from 'react';
import { api } from '../lib/api.ts';
import { useApp } from '../lib/store.tsx';
import { Button } from './ui/button.tsx';

interface ConnectGoogleProps extends ComponentProps<typeof Button> {
  part: 'mail' | 'calendar';
  isAgain?: boolean;
  isReady?: boolean;
}

export function ConnectGoogle({
  part,
  isAgain,
  isReady = true,
  children,
  ...rest
}: ConnectGoogleProps) {
  const { showToast } = useApp();
  const [isBusy, setIsBusy] = useState(false);
  const service = part === 'mail' ? 'Gmail' : 'Google Calendar';

  const connect = async () => {
    setIsBusy(true);

    try {
      const answer = await api<{ data: { url: string } }>('POST', `/api/google/${part}`);
      location.href = answer.data.url;
    } catch (error) {
      showToast((error as Error).message, { bad: true });
      setIsBusy(false);
    }
  };

  return (
    <Button
      size="sm"
      variant={isReady ? 'default' : 'outline'}
      aria-label={isAgain ? `Connect ${service} again` : `Connect ${service}`}
      disabled={isBusy || !isReady}
      onClick={connect}
      {...rest}
    >
      {children ?? (isAgain ? 'Connect again' : 'Connect')}
    </Button>
  );
}
