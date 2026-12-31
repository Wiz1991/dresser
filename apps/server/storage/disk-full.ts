const FULL = /SQLITE_FULL|database or disk is full/;

export function isDiskFull(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  return FULL.test(error.message) || isDiskFull(error.cause);
}
