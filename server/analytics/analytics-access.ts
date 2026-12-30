const EUROPE = 'https://eu.i.posthog.com';

const read = (name: string) => process.env[name]?.trim() || undefined;

export function getAnalyticsAccess(): { key: string; host: string } | undefined {
  const key = read('POSTHOG_KEY');
  return key ? { key, host: (read('POSTHOG_HOST') ?? EUROPE).replace(/\/+$/, '') } : undefined;
}

export const hasAnalytics = () => !!getAnalyticsAccess();
