import { deliver, setMail } from '@komoda/server/worker/stand-ins/deliver.ts';
import { afterEach, expect, it, vi } from 'vitest';

const MAIL = { to: 'ben@example.com', subject: 'Hello', text: 'Hello', html: '<p>Hello</p>' };
const FROM = { address: 'hello@komoda.test', name: 'Komoda' };

afterEach(() => setMail());

it('hands an email to the binding of the Worker', async () => {
  const send = vi.fn(async () => ({ messageId: '1' }));
  setMail({ send });
  await deliver(MAIL, FROM);

  expect(send).toHaveBeenCalledWith({
    ...MAIL,
    from: { email: 'hello@komoda.test', name: 'Komoda' },
  });
});

it('says why with the code only, never with the address', async () => {
  const refusal = Object.assign(new Error('ben@example.com is blocked'), { code: 'E_BLOCKED' });

  setMail({
    send: async () => {
      throw refusal;
    },
  });

  await expect(deliver(MAIL, FROM)).rejects.toThrow(/^E_BLOCKED$/);
});

it('fails when the binding is missing', async () => {
  await expect(deliver(MAIL, FROM)).rejects.toThrow('EMAIL is not connected');
});
