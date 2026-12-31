import { env } from 'cloudflare:workers';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Sender {
  address: string;
  name: string;
}

export async function deliver(mail: Mail, { address, name }: Sender) {
  if (!env.EMAIL) {
    throw new Error('EMAIL is not connected');
  }

  try {
    await env.EMAIL.send({ ...mail, from: { email: address, name } });
  } catch (error) {
    throw new Error((error as { code?: string }).code ?? 'unknown');
  }
}
