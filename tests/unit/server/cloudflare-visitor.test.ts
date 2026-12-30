import { expect, test } from 'vitest';
import { nameVisitor } from '../../../cloudflare/app/visitor.ts';

const HOME = { FORWARD_KEY: 'right' };

const ask = (headers: Record<string, string>) => {
  const request = new Request('https://temporary.example.net/api/state?a=1', { headers });
  const { url, headers: named } = nameVisitor(request, HOME);
  return { url, visitor: named.get('x-forwarded-for'), named };
};

test('a forwarded request gets its first address and visitor back', () => {
  const { url, visitor, named } = ask({
    'x-komoda-key': 'right',
    'x-komoda-address': 'https://komoda.example.com',
    'x-komoda-visitor': '203.0.113.7',
    'cf-connecting-ip': '198.51.100.1',
  });

  expect(url).toBe('https://komoda.example.com/api/state?a=1');
  expect(visitor).toBe('203.0.113.7');
  expect(named.has('x-komoda-key')).toBe(false);
});

test('nobody else can choose who they are or which address they came to', () => {
  const { url, visitor, named } = ask({
    'x-komoda-key': 'wrong',
    'x-komoda-address': 'https://komoda.example.com',
    'x-komoda-visitor': '203.0.113.7',
    'x-forwarded-for': '203.0.113.7',
    'x-forwarded-host': 'evil.example',
    'cf-connecting-ip': '198.51.100.1',
  });

  expect(url).toBe('https://temporary.example.net/api/state?a=1');
  expect(visitor).toBe('198.51.100.1');
  expect(named.has('x-forwarded-host')).toBe(false);
});
