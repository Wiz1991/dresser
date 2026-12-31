import { useEffect, useRef, useState } from 'react';
import { countEvent } from '../../lib/analytics.ts';
import type { Place } from '../../lib/place.ts';
import { navigate, watchLeaving } from '../../lib/route.ts';
import { useApp } from '../../lib/store.tsx';
import { getCurrency } from '../../lib/world.ts';
import {
  deleteProgress,
  readProgress,
  STEP_COUNT,
  STEP_NAMES,
  saveProgress,
  type WelcomeProgress,
} from './welcome-progress.ts';

const LOCATION_WAIT = 12_000;
const LOCATION_MAX_AGE = 60 * 60_000;

const blur = (degrees: number) => Math.round(degrees * 100) / 100;

export function useWelcome() {
  const { state, submitChange, showToast } = useApp();
  const [progress, setProgress] = useState(() =>
    readProgress(state.who ?? '', state.settings.onboarded),
  );
  const [busyWith, setBusyWith] = useState<'leaving' | 'place' | 'here' | null>(null);
  const { step } = progress;
  const { onboarded: isOnboarded } = state.settings;

  const isFirstTime = useRef(!isOnboarded).current;
  const countStep = (event: string) => countEvent(event, { step: STEP_NAMES[step], isFirstTime });

  useEffect(() => countStep('welcome step seen'), [step]);

  const change = (patch: Partial<WelcomeProgress>) =>
    setProgress(current => {
      const changed = { ...current, ...patch };
      saveProgress(changed);
      return changed;
    });

  const leave = async (address = 'today') => {
    const hasLeft = watchLeaving();
    setBusyWith('leaving');

    const isKept =
      isOnboarded || (await submitChange('PATCH', '/api/settings', { onboarded: true }));

    setBusyWith(null);

    if (isKept) {
      countStep('welcome finished');
      deleteProgress();

      if (!hasLeft() && location.hash !== `#${address}`) {
        navigate(address);
      }
    }
  };

  const goNext = () => (step < STEP_COUNT ? change({ step: step + 1 }) : leave());

  const skip = () => {
    countStep('welcome step skipped');
    return goNext();
  };

  const savePlace = async ({ name, lat, lon, code }: Place) => {
    setBusyWith('place');
    const currency = code && getCurrency(code);

    const answer = await submitChange('PATCH', '/api/settings', {
      place: { name, lat, lon },
      ...(currency && { country: code, currency }),
    });

    setBusyWith(null);

    if (answer) {
      await leave();
    }
  };

  const locate = () => {
    setBusyWith('here');

    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        savePlace({ name: 'My area', lat: blur(coords.latitude), lon: blur(coords.longitude) }),
      error => {
        setBusyWith(null);
        const isRefused = error.code === 1;
        const reason = isRefused ? 'Location is off' : 'No location found';
        showToast(`${reason}. Type a town`, { bad: true });
      },
      { timeout: LOCATION_WAIT, maximumAge: LOCATION_MAX_AGE },
    );
  };

  return {
    step,
    fit: progress.fit,
    isBusy: busyWith !== null,
    isLocating: busyWith === 'here',
    change,
    goNext,
    skip,
    leave,
    isOnboarded,
    isSaving: !!progress.isSaving,
    savePlace,
    locate,
  };
}

export type Welcome = ReturnType<typeof useWelcome>;
