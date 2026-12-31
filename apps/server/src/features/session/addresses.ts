export const normaliseEmail = (email: string) => email.trim().toLowerCase();

export const getOwnerEmail = () => normaliseEmail(process.env.OWNER_EMAIL ?? '');

export const hasEmailSignIn = () => process.env.EMAIL_SIGN_IN?.trim() === 'on';

function getAllowedMails(): string[] {
  const others = (process.env.ALLOWED_EMAILS ?? '').split(/[\s,;]+/).map(normaliseEmail);
  const addresses = [getOwnerEmail(), ...others].filter(address => address.includes('@'));
  return [...new Set(addresses)];
}

export const getMailbox = (email: string) =>
  normaliseEmail(email).replace(
    /^(.+)@(?:gmail|googlemail)\.com$/,
    (_, name: string) => name.replaceAll('.', '') + '@gmail.com',
  );

export const isAllowed = (email: string) => getAllowedMails().includes(normaliseEmail(email));

export function getListedEmail(email: string): string {
  const mailbox = getMailbox(email);
  return getAllowedMails().find(listed => getMailbox(listed) === mailbox) ?? normaliseEmail(email);
}
