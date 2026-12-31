export const getMostCommon = <T>(values: T[]): T | undefined =>
  [...Map.groupBy(values, value => value)].sort(
    ([, one], [, other]) => other.length - one.length,
  )[0]?.[0];
