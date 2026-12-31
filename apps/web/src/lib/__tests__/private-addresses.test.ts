import { expect, it } from 'vitest';
import { removeAddressDetails } from '../private-addresses.ts';

it('leaves only the page in every address, and no emails', () => {
  const event = {
    event: '$exception',
    properties: {
      $current_url: 'https://komoda.example/?share=1#item-s7/fit',
      $web_vitals: [{ url: 'https://komoda.example/#item-s7', value: 3 }],
      message: 'Failed "https://komoda.example/#item-s7" for ann@example.com',
    },
  };

  expect(removeAddressDetails(event)).toEqual({
    event: '$exception',
    properties: {
      $current_url: 'https://komoda.example/',
      $web_vitals: [{ url: 'https://komoda.example/', value: 3 }],
      message: 'Failed "https://komoda.example/" for …@…',
    },
  });
});
