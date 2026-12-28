export const rateLimit = (max: number, minutes = 1) => ({
  config: { rateLimit: { max, timeWindow: `${minutes} minute${minutes === 1 ? '' : 's'}` } },
});

export const ALSO_TABLETS = { config: { tablet: true } };
