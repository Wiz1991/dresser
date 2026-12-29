const CODES = ['SQLITE_FULL', 'ENOSPC', 'EDQUOT'];

export function isDiskFull(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const { code } = error as NodeJS.ErrnoException;
  return CODES.includes(code ?? '') || isDiskFull(error.cause);
}
