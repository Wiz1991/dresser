import { useState } from 'react';
import { create } from 'zustand';
import { Button } from '../components/ui/button.tsx';
import { Icon, type IconName } from '../components/ui/Icon.tsx';
import { IconButton } from '../components/ui/IconButton.tsx';
import { Sheet } from '../components/ui/Sheet.tsx';
import { countEvent } from './analytics.ts';
import { isIos, isStandalone, useUpdate } from './pwa.tsx';

type InstallPrompt = Event & {
  prompt: () => Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

type How = 'ask' | ManualHow | 'https' | null;
type ManualHow = 'ios' | 'mac' | 'android' | 'windows';

const useBrowser = create<{ prompt?: InstallPrompt; isInstalled?: boolean }>(() => ({}));

const findSafariVersion = () => Number(/Version\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0);

function canAddToDock() {
  const { userAgent } = navigator;
  const isMac = /Macintosh/.test(userAgent) && !/Chrom|Edg|Firefox|OPR/.test(userAgent);
  return isMac && /Version\/\d+.*Safari/.test(userAgent) && findSafariVersion() >= 17;
}

const isAndroid = () => /Android/.test(navigator.userAgent);
const findFirefoxVersion = () => Number(/Firefox\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0);

function findManualHow(): ManualHow | null {
  if (isIos()) {
    return 'ios';
  }
  if (isAndroid()) {
    return 'android';
  }
  if (canAddToDock()) {
    return 'mac';
  }

  return /Windows/.test(navigator.userAgent) && findFirefoxVersion() >= 143 ? 'windows' : null;
}

function findHow(): How {
  const { prompt, isInstalled } = useBrowser.getState();
  if (isInstalled || isStandalone()) {
    return null;
  }
  if (!isSecureContext) {
    return 'https';
  }

  return prompt ? 'ask' : findManualHow();
}

const useInstall = () => useBrowser(findHow);

export function watchInstall() {
  addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    useBrowser.setState({ prompt: event as InstallPrompt });
  });

  addEventListener('appinstalled', () => {
    useBrowser.setState({ isInstalled: true, prompt: undefined });
    endOffer();
    countEvent('app installed');
  });
}

async function askToInstall() {
  const { prompt } = useBrowser.getState();
  if (!prompt) {
    return;
  }

  await prompt.prompt();
  const { outcome } = await prompt.userChoice;
  useBrowser.setState({ prompt: undefined, isInstalled: outcome === 'accepted' });
}

const OFFER_KEY = 'dresser.install';

function readOffer() {
  try {
    return localStorage.getItem(OFFER_KEY);
  } catch {
    return 'done';
  }
}

function writeOffer(value: 'offer' | 'done') {
  try {
    localStorage.setItem(OFFER_KEY, value);
  } catch {}

  useBrowser.setState({});
}

const endOffer = () => writeOffer('done');
const isOffered = () => readOffer() === 'offer';

const isPhone = () =>
  matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;

export function offerInstall() {
  if (!readOffer() && isPhone() && !isStandalone()) {
    writeOffer('offer');
  }
}

type Step = [icon: IconName, text: string];

const MAC_STEPS: Step[] = [
  ['share', 'Share'],
  ['dock', 'Add to Dock'],
];

const WINDOWS_STEPS: Step[] = [['apps', 'Web apps button in the address bar']];

const listAndroidSteps = (): Step[] => [
  ['menu', 'Menu'],
  ['addhome', findFirefoxVersion() ? 'Install' : 'Add to Home screen'],
];

function findShareMenu(version: number): Step[] {
  if (!/iPhone|iPod/.test(navigator.userAgent) || version < 26) {
    return [];
  }

  return version === 26 ? [['more', 'More']] : [['pagemenu', 'Page menu']];
}

function listSteps(how: ManualHow): Step[] {
  if (how === 'mac') {
    return MAC_STEPS;
  }
  if (how === 'windows') {
    return WINDOWS_STEPS;
  }
  if (how === 'android') {
    return listAndroidSteps();
  }

  const version = findSafariVersion();
  const viewMore: Step[] = version < 26 ? [] : [['chevron', 'View More']];

  return [
    ...findShareMenu(version),
    ['share', 'Share'],
    ...viewMore,
    ['addhome', 'Add to Home Screen'],
  ];
}

const InstallSteps = ({ how, close }: { how: ManualHow; close: () => void }) => (
  <Sheet title="Install app" close={close}>
    <ol className="divide-y border-y">
      {listSteps(how).map(([icon, text]) => (
        <li key={text} className="flex min-h-14 items-center gap-4 text-sm">
          <Icon name={icon} size={24} />
          {text}
        </li>
      ))}
    </ol>
  </Sheet>
);

export function useInstallButton() {
  const how = useInstall();
  const [isOpen, setIsOpen] = useState(false);
  const manualHow = how === 'ask' || how === 'https' ? null : how;

  const press = () => {
    if (how === 'ask') {
      askToInstall();
    } else if (manualHow) {
      setIsOpen(true);
    }
  };

  const sheet =
    isOpen && manualHow ? <InstallSteps how={manualHow} close={() => setIsOpen(false)} /> : null;

  return { how, press, sheet };
}

export function InstallBar() {
  const isOnOffer = useBrowser(isOffered);
  const hasUpdate = useUpdate();
  const { how, press, sheet } = useInstallButton();
  const isShown = isOnOffer && !hasUpdate && (how === 'ask' || how === 'ios' || how === 'android');

  const accept = () => {
    press();
    endOffer();
  };

  return (
    <>
      {isShown && (
        <div
          className="fixed bottom-[calc(5rem+var(--dock,0px)+env(safe-area-inset-bottom,0px))] left-1/2 z-40 flex w-max -translate-x-1/2 items-center rounded-md border bg-background p-1 text-sm lg:bottom-[calc(1.5rem+var(--dock,0px))]"
          role="region"
          aria-label="Install app"
        >
          <Button variant="ghost" size="sm" onClick={accept}>
            <Icon name="addhome" size={18} />
            Install app
          </Button>
          <IconButton icon="close" label="Dismiss" iconSize={16} onClick={endOffer} />
        </div>
      )}
      {sheet}
    </>
  );
}
