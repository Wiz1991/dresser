/** decodeURIComponent, but a stray "%" leaves the text as it is instead of throwing. */
export function decodeUrl(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
