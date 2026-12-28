export const TUESDAY = 0;
export const WEDNESDAY = 1;
export const THURSDAY = 2;
export const FRIDAY = 3;
export const SATURDAY = 4;
export const SUNDAY = 5;

export const onDay = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, 22 + day, hour, minute).getTime();
