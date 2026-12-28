import { useEffect, useState } from 'react';
import { api } from '../../lib/api.ts';

export interface PhotoServices {
  read?: string;
  tryon?: string;
}

export function usePhotoServices(isNeeded: boolean) {
  const [services, setServices] = useState<PhotoServices | null>(null);

  useEffect(() => {
    if (!isNeeded) {
      return;
    }

    api<{ data: PhotoServices }>('GET', '/api/ai/where').then(
      answer => setServices(answer.data),
      () => setServices(null),
    );
  }, [isNeeded]);

  return services;
}
