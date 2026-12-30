import type { Mail, Sender } from '../../server/mail/deliver.ts';

export interface MailBinding {
  send(mail: Mail & { from: { email: string; name: string } }): Promise<unknown>;
}

let binding: MailBinding | undefined;

export const setMail = (email?: MailBinding) => {
  binding = email;
};

export const DELIVERY_SETTINGS: string[] = [];

export async function deliver(mail: Mail, { address, name }: Sender) {
  if (!binding) {
    throw new Error('EMAIL is not connected');
  }

  try {
    await binding.send({ ...mail, from: { email: address, name } });
  } catch (error) {
    throw new Error((error as { code?: string }).code ?? 'unknown');
  }
}
