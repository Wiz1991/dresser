const WAYS = ['password', 'google', 'none'] as const;
export type SignInWay = (typeof WAYS)[number];

export function getSignInWay(): SignInWay {
  const setting = (process.env.SIGN_IN ?? '').trim().toLowerCase();

  if (!setting) {
    const hasList = [process.env.OWNER_EMAIL, process.env.ALLOWED_EMAILS].some(list =>
      list?.trim(),
    );

    return hasList ? 'google' : 'password';
  }

  const way = WAYS.find(one => one === setting);
  if (!way) {
    throw new Error(`SIGN_IN is "${setting}". It can be ${WAYS.join(', ')}.`);
  }

  return way;
}

export const hasEmailSignIn = () =>
  process.env.EMAIL_SIGN_IN?.trim() === 'on' && getSignInWay() === 'google';
