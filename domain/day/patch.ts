/** The fields that change. Null takes one away. */
export type Patch<T> = { [K in keyof T]?: T[K] | null };

type NonEmptyFields<T> = { [Key in keyof T]: Exclude<T[Key], null | undefined> };
/** Leaves out the fields that are null or undefined. */
export const removeEmptyFields = <T extends object>(fields: T) =>
  Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== null && value !== undefined),
  ) as NonEmptyFields<T>;

export const applyPatch = <T extends object>(thing: T, patch: Patch<T>): T =>
  removeEmptyFields({ ...thing, ...patch }) as T;
