import { beforeEach, describe, expect, it } from 'vitest';
import { type Shopping, startShopping } from '../../fixtures/shopping.ts';

let dresser: Shopping;

beforeEach(async () => {
  dresser = await startShopping();
});

const ask = (question: object) => dresser.post('/api/fit/sizechart', question);
const answerTo = async (question: object) => (await ask(question)).body.data;
const SHIRT_M = { type: 'shirt', size: 'M' };

describe('a pasted size chart', () => {
  it('is used when it measures the garment', async () => {
    const reply = await ask({
      ...SHIRT_M,
      text: 'Garment measurements (cm)\nSize\tS\tM\tL\nChest width\t52\t55\t58\nBody length\t72\t74\t76\nSleeve length\t63\t64\t65',
    });

    expect(reply.status).toBe(200);
    expect(reply.body.data.fit).toMatchObject({ chest: 55 });
    expect(reply.body.data.note).toBeTruthy();
  });

  it('is not used when it measures the body, and the answer says so', async () => {
    const { fit, note } = await answerTo({
      ...SHIRT_M,
      text: 'Body measurements in cm\nSize S M L\nChest 88-92 96-100 104-108\nWaist 76-80 84-88 92-96',
    });

    expect(fit).toEqual({});
    expect(note).toMatch(/body/i);
  });
});

describe('a link to the product', () => {
  const shirt = () => `${dresser.shop.url}/en_gb/productpage.1023456002.html`;

  it('says first what the product is: type, name, sizes and picture', async () => {
    const answer = await answerTo({ url: shirt() });

    expect(answer).toMatchObject({
      type: 'shirt',
      name: 'Regular Fit Oxford shirt',
      fit: {},
      about: {
        price: expect.any(Number),
        currency: 'GBP',
        image: expect.any(String),
        item: {
          name: 'Regular Fit Oxford shirt',
          type: 'shirt',
          hex: expect.stringMatching(/^#/),
        },
      },
    });

    expect(dresser.server.media.getRow(answer.about.image)).toBeTruthy();
    expect(answer.sizes).toEqual(expect.arrayContaining(['S', 'M']));
    expect(answer.note).toBeUndefined();
  });

  it('is opened once for that and for every size', async () => {
    const url = shirt();

    await ask({ url });

    for (const size of ['S', 'M']) {
      expect((await answerTo({ url, type: 'shirt', size })).note).toBeTruthy();
    }

    const pages = dresser.shop.seen.filter(path => path.includes('productpage'));
    expect(pages).toHaveLength(1);
  });

  it('gives the type from the address when the shop does not let its page be read', async () => {
    const trousers = `${dresser.shop.url}/walled/pleated-wool-trousers-p0754.html`;

    expect(await answerTo({ url: trousers })).toMatchObject({
      type: 'trousers',
      fit: {},
      note: expect.any(String),
    });

    expect((await answerTo({ url: `${dresser.shop.url}/walled` })).type).toBeUndefined();
  });

  it('asks for the chart to be copied when the shop does not let its page be read', async () => {
    const { note } = await answerTo({ ...SHIRT_M, url: `${dresser.shop.url}/walled` });

    expect(note).toMatch(/copy|paste/i);
  });
});

describe('a product page without a size chart', () => {
  const HTML = 'text/html; charset=utf-8';

  const createGuide = (chest: string) =>
    `<title>Size guide</title><h2>Men</h2><table><tr><th>Size</th><th>S</th><th>M</th></tr>
    <tr><th>Chest (cm)</th><td>88-94</td><td>${chest}</td></tr></table>`;

  const addPage = (path: string, body: string) => {
    dresser.shop.pages[path] = [200, HTML, body];
  };

  const addWalledPage = (path: string) => {
    dresser.shop.pages[path] = [403, HTML, 'Access Denied'];
    return `${dresser.shop.url}${path}`;
  };

  const linkTo = (path: string) => {
    const address = '/en_gb/productpage.1023456002.html';
    const [, , page] = dresser.shop.pages[address];
    addPage(address, String(page).replace('</footer>', `<a href="${path}">Help</a></footer>`));
    return `${dresser.shop.url}${address}`;
  };

  const askElsewhere = (url: string, size = 'M') =>
    answerTo({ url, type: 'shirt', size, elsewhere: true });

  it('is answered from the size guide that the page links to', async () => {
    addPage('/help/size-guide', createGuide('95-101'));

    expect(await askElsewhere(linkTo('/help/size-guide'))).toMatchObject({
      fit: {},
      body: { chest: [95, 101] },
      guide: { url: `${dresser.shop.url}/help/size-guide` },
    });
  });

  it('goes by the department that the page names, not by the one in the settings', async () => {
    addPage('/help/size-guide', createGuide('95-101').replace('Men', 'Women'));
    const url = linkTo('/help/size-guide');
    const address = new URL(url).pathname;
    const [, , page] = dresser.shop.pages[address];

    addPage(
      address,
      String(page).replace('<main>', '<main><nav class="breadcrumb">Women / Shirts</nav>'),
    );

    await dresser.patch('/api/settings', { dept: 'men' });

    const { guide, body } = await askElsewhere(url);

    expect(body).toEqual({ chest: [95, 101] });
    expect(guide.department).toBe('women');
  });

  it('is answered from a guide that is one page further', async () => {
    addPage(
      '/size-guides',
      '<a href="/size-guide/women">Women</a><a href="/size-guide/men">Men</a>',
    );

    addPage('/size-guide/men', createGuide('95-101'));

    const { guide } = await askElsewhere(linkTo('/size-guides'));

    expect(guide.url).toBe(`${dresser.shop.url}/size-guide/men`);
  });

  it('is not looked for unless that is asked for', async () => {
    addPage('/help/size-guide', createGuide('95-101'));

    const answer = await answerTo({ ...SHIRT_M, url: linkTo('/help/size-guide') });

    expect(answer.guide).toBeUndefined();
    expect(answer.body).toBeUndefined();
  });

  it('is looked for on the web once for all sizes, and the address is remembered', async () => {
    dresser.useAI();
    addPage('/brand-sizes', createGuide('95-101'));
    dresser.ai.answers.sizeguide = { pages: [`${dresser.shop.url}/brand-sizes`] };
    const url = addWalledPage('/walled/oxford-shirt-p0754.html');

    for (const size of ['S', 'M']) {
      expect((await askElsewhere(url, size)).guide.url).toContain('/brand-sizes');
    }

    const other = addWalledPage('/walled/linen-shirt-p0755.html');
    expect((await askElsewhere(other)).guide.url).toContain('/brand-sizes');

    const searches = dresser.ai.calls.filter(call => call.what === 'sizeguide');
    expect(searches).toHaveLength(1);
  });

  it('still says what to do when no guide is found', async () => {
    const answer = await askElsewhere(addWalledPage('/walled/oxford-shirt-p0754.html'));

    expect(answer.note).toMatch(/copy|paste/i);
    expect(answer.guide).toBeUndefined();
  });
});

describe('a question that is not complete', () => {
  it.each([
    ['without a chart or a link', SHIRT_M],
    ['with a type but no size', { url: 'https://shop.example/a', type: 'shirt' }],
    ['with a chart but no type', { text: 'Chest 54 cm', size: 'M' }],
  ])('is refused %s', async (_, question) => {
    expect((await ask(question)).status).toBe(400);
  });
});
