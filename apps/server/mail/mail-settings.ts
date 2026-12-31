import { DELIVERY_SETTINGS } from './deliver.ts';

const NAMES = ['MAIL_FROM', ...DELIVERY_SETTINGS];
const DAILY_LIMIT = 90;

const read = (name: string) => process.env[name]?.trim() ?? '';

export const getMailSettings = () => ({
  from: read('MAIL_FROM'),
  dailyLimit: Number(read('MAIL_DAILY_LIMIT') || DAILY_LIMIT),
});

export function checkMailSettings() {
  const missing = NAMES.filter(name => !read(name));

  if (missing.length) {
    throw new Error(`EMAIL_SIGN_IN=on needs ${missing.join(', ')}, to send codes by email.`);
  }
  if (!/^[^\s<>@]+@[^\s<>@]+$/.test(read('MAIL_FROM'))) {
    throw new Error('MAIL_FROM must be an email address and nothing else.');
  }
  if (!/^([1-9]\d*)?$/.test(read('MAIL_DAILY_LIMIT'))) {
    throw new Error('MAIL_DAILY_LIMIT must be a whole number from 1, or empty for 90.');
  }
}
