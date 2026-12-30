const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy': CSP,
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), screen-wake-lock=(self), geolocation=(self), microphone=(self)',
};

export const HTTPS_ONLY = { 'strict-transport-security': 'max-age=31536000' };
