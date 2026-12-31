export const describeUnreadable = (error: unknown) =>
  /HEIC/.test((error as Error).message)
    ? 'Can’t open HEIC. Use a JPEG photo'
    : 'Can’t open this photo';
