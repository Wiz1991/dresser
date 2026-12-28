// Which addresses may sign in, and when two spellings mean the same mailbox. The list is in the settings of the server only.

/** An address the way it is stored and compared. */
export const normaliseEmail = (email: string) => email.trim().toLowerCase();

/** The address of the one who runs the server. It is always allowed and cannot be taken away from inside the app, so nobody can lock themselves out. */
export const getOwnerEmail = () => normaliseEmail(process.env.OWNER_EMAIL ?? '');

/** Everybody who may sign in, from the settings of the server: OWNER_EMAIL and ALLOWED_EMAILS, separated by commas. */
function allowedMails(): string[] {
  const others = (process.env.ALLOWED_EMAILS ?? '').split(/[\s,;]+/).map(normaliseEmail);
  const addresses = [getOwnerEmail(), ...others].filter(address => address.includes('@'));
  return [...new Set(addresses)];
}

/** Gmail ignores dots in front of the @ and has two names for its domain, so these reach one and the same account. */
const getMailbox = (email: string) =>
  normaliseEmail(email).replace(
    /^(.+)@(?:gmail|googlemail)\.com$/,
    (_, name: string) => name.replaceAll('.', '') + '@gmail.com',
  );

export const isAllowed = (email: string) => allowedMails().includes(normaliseEmail(email));

/** The address as it was entered here, when Google writes the same mailbox another way. */
export function getListedEmail(email: string): string {
  const mailbox = getMailbox(email);
  return allowedMails().find(listed => getMailbox(listed) === mailbox) ?? normaliseEmail(email);
}
