import type { AskImages } from '@komoda/pictures/cloudflare-images.ts';

export const askServer =
  (url: string): AskImages =>
  async (file, steps, output) => {
    const answer = await fetch(url, {
      method: 'POST',
      headers: { 'x-do': JSON.stringify({ steps, output }) },
      body: file as BodyInit,
    });

    if (!answer.ok) {
      throw new Error(await answer.text());
    }

    return Buffer.from(await answer.arrayBuffer());
  };
