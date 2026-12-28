// What the names, web addresses and codes of shops say before a page is opened.
import { describe, expect, it } from 'vitest';
import { findLink, getFactsFromUrl } from '../../../server/features/imports/intake/shared-link.ts';
import { cleanProductName } from '../../../server/features/imports/product/names.ts';
import {
  getCodeFromUrl,
  removeTrackingParameters,
} from '../../../server/features/imports/product/product-address.ts';
import {
  getLargerPictureUrls,
  isPictureUrl,
} from '../../../server/features/imports/product/shop-pictures.ts';
import { findShopByName, getShopByUrl } from '../../../server/features/imports/product/shops.ts';
import { getProductCode } from '../../../server/features/imports/product-code.ts';

describe('the name of a product', () => {
  it('loses the brand, the shop, the colour and who it is for', () => {
    const title = 'Oxford shirt - White - Men - ARKET GB';

    expect(cleanProductName(title, 'Arket', 'Arket', 'White')).toBe('Oxford shirt');
    expect(cleanProductName("Men's Heavyweight Tee | Gap", 'Gap', 'Gap')).toBe('Heavyweight Tee');
  });

  it('keeps a first word that is the colour, also without a brand', () => {
    expect(cleanProductName('White shirt - Arket', undefined, 'Arket', 'White')).toBe(
      'White shirt',
    );
  });
});

describe('the address of a product', () => {
  it('loses what only serves tracking, and keeps the colour', () => {
    expect(removeTrackingParameters('https://a.com/p?gclid=1&color=09#x')).toBe(
      'https://a.com/p?color=09',
    );
  });

  it.each([
    ['https://www.uniqlo.com/uk/en/products/E455365-000/00?colorDisplayCode=09', '455365'],
    ['https://www.nike.com/gb/t/air-force-1-abc/CW2288-111', 'CW2288-111'],
    ['https://www.arket.com/en-gb/product/oxford-shirt-1123456001/', '1123456001'],
  ])('%s holds the code %s', (address, code) => {
    expect(getCodeFromUrl(address)).toBe(code);
  });
});

describe('a link in what somebody shares', () => {
  it('is read as it stands when a "%" in it means nothing', () => {
    const facts = getFactsFromUrl('https://www.arket.com/men/100%-linen-shirt');

    expect(facts).toMatchObject({ type: 'shirt', store: 'Arket' });
  });

  it('may come without https', () => {
    expect(findLink('zara.com/uk/en/x-p07545300.html')).toContain('https://zara.com/');
  });

  it.each(['S/M shirt', 'javascript:alert(1)'])('is not seen in "%s"', text => {
    expect(findLink(text)).toBeNull();
  });
});

describe('a code on a tag', () => {
  it('leads to the page of its shop where the address can be told', () => {
    expect(getProductCode('422992')).toMatchObject({
      kind: 'uniqlo',
      urls: ['https://www.uniqlo.com/uk/en/products/E422992-000/00'],
    });
    expect(getProductCode('Art. No. 1023456002', 'DE')).toMatchObject({
      kind: 'hm',
      urls: ['https://www2.hm.com/de_de/productpage.1023456002.html'],
    });
  });

  it('is recognised by its shape', () => {
    expect(getProductCode('7545/300/403')).toMatchObject({ kind: 'zara' });
    expect(getProductCode('CW2288 111')).toMatchObject({ kind: 'nike', code: 'CW2288-111' });
  });

  it('is a barcode only when its check digit is right', () => {
    expect(getProductCode('5901234123457')).toMatchObject({ kind: 'ean' });
    expect(getProductCode('5901234123458')).toBeNull();
  });

  it('belongs to the shop that is named beside it', () => {
    expect(getProductCode('Uniqlo 450531 navy')).toMatchObject({
      kind: 'uniqlo',
      code: '450531',
      shop: 'Uniqlo',
    });
    expect(getProductCode('arket 1023456002')).toMatchObject({ shop: 'Arket', urls: [] });
    expect(getProductCode('Mango 450531 shirt')).toMatchObject({ shop: 'Mango', urls: [] });
  });

  it.each(['black oxford shirt', 'levis 501 jeans'])('is not seen in "%s"', text => {
    expect(getProductCode(text)).toBeNull();
  });
});

describe('the shop', () => {
  it('is known by the part of the address that somebody had to register', () => {
    expect(getShopByUrl('order.mail.zara.com').name).toBe('Zara');
    expect(getShopByUrl('www.zalando.co.uk')).toMatchObject({ name: 'Zalando', own: false });
  });

  it('gets its name from the address when it is not known', () => {
    expect(getShopByUrl('www.fine-knits.co.uk').name).toBe('Fine knits');
  });

  it('is found among other words, unless its name is an ordinary word', () => {
    expect(findShopByName('zara oxford shirt')?.name).toBe('Zara');
    expect(findShopByName('the next gap')).toBeUndefined();
  });
});

describe('the address of a picture', () => {
  it.each(['https://a.com/open.gif?u=1', 'https://a.com/img/logo.png'])(
    'is not worth a download when it is a tracking pixel or a logo: %s',
    address => {
      expect(isPictureUrl(address)).toBe(false);
    },
  );

  it('is asked for in a useful size first, then as it was given', () => {
    expect(getLargerPictureUrls('https://a.com/i.jpg?imwidth=120')).toEqual([
      'https://a.com/i.jpg?imwidth=1200',
      'https://a.com/i.jpg?imwidth=120',
    ]);
  });
});
