const MEAN_SUN = { day: 1.2, night: 0.4, both: 0.8 };

export const getVapour = (temp: number, humidity: number) =>
  (humidity / 100) * 6.105 * Math.exp((17.27 * temp) / (237.7 + temp));

export const getApparent = (
  { temp, vapour, wind }: Record<'temp' | 'vapour' | 'wind', number>,
  time: keyof typeof MEAN_SUN,
) => temp + 0.348 * vapour - 0.7 * wind - 4.25 + MEAN_SUN[time];
