export const createChangeId = (prefix: string, key: string, nth: number) =>
  prefix + key + (nth ? `-${nth}` : '');
