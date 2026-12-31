import type { EventMessage } from 'posthog-node';

const LONGEST = 300;
const EMAIL = /[^\s"'<>@]+@[^\s"'<>@]+\.[a-z]{2,}/gi;
const VALUES_IN_QUERY = /\bparams:[\s\S]*/;

export const cleanText = (text: string) =>
  text.replace(VALUES_IN_QUERY, 'params: …').replace(EMAIL, '…@…');

export const cleanMessage = (message: string) => cleanText(message).slice(0, LONGEST);

interface SentError {
  value?: string;
}

export function removePrivateDetails<T extends Pick<EventMessage, 'properties'>>(event: T): T {
  const errors = event.properties?.$exception_list as SentError[] | undefined;
  if (!errors) {
    return event;
  }

  const cleaned = errors.map(error => ({ ...error, value: cleanMessage(error.value ?? '') }));
  return { ...event, properties: { ...event.properties, $exception_list: cleaned } };
}
