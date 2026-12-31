export const BOT_CHECK_ORIGIN = 'https://challenges.cloudflare.com';

const getContentPolicy = (elsewhere: string) =>
  [
    "default-src 'self'",
    "img-src 'self' data: blob:",
    "style-src 'self' 'unsafe-inline'",
    `script-src 'self' 'wasm-unsafe-eval'${elsewhere}`,
    `frame-src 'self'${elsewhere}`,
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

export const getSecurityHeaders = ({ hasBotCheck }: { hasBotCheck: boolean }) => ({
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy': getContentPolicy(hasBotCheck ? ` ${BOT_CHECK_ORIGIN}` : ''),
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), screen-wake-lock=(self), geolocation=(self), microphone=(self)',
});

export const HTTPS_ONLY = { 'strict-transport-security': 'max-age=31536000' };
