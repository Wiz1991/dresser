import { useEffect } from 'react';

export function useScreenAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let isGone = false;

    const requestLock = async () => {
      if (isGone || document.hidden || (lock && !lock.released)) {
        return;
      }

      try {
        const granted = await navigator.wakeLock?.request('screen');

        if (isGone) {
          granted?.release();
        } else {
          lock = granted ?? null;
        }
      } catch {}
    };

    requestLock();
    document.addEventListener('visibilitychange', requestLock);
    document.addEventListener('pointerdown', requestLock);

    return () => {
      isGone = true;
      document.removeEventListener('visibilitychange', requestLock);
      document.removeEventListener('pointerdown', requestLock);
      lock?.release().catch(() => {});
    };
  }, []);
}
