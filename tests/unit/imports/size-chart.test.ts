import { readChart } from '@komoda/documents/size-charts/read-chart.ts';
import type { AppContext } from '@komoda/server/context.ts';
import { readSizeChart } from '@komoda/server/features/imports/size-chart.ts';
import { describe, expect, it } from 'vitest';

const JUMPER_CHART = `Product measurements (cm)
Size\tS\tM\tL
Body length back\t67\t70\t73
Shoulder width\t44\t46\t48
Body width\t52\t55\t58
Sleeve length (centre back)\t82\t85\t88`;

describe('a chart of the garment', () => {
  it('is read with the sizes across the top', () => {
    const chart = readChart(JUMPER_CHART, 'knit', 'M');

    expect(chart).toMatchObject({
      kind: 'garment',
      fit: { chest: 55, shoulder: 46, length: 70, sleeve: 62 },
    });
  });

  it('is read with the sizes down the side, and turned from inches into centimetres', () => {
    const chart = readChart(
      `Garment measurements in inches
Size | Waist | Front rise | Inseam | Leg opening | Thigh
30 | 31 | 10 1/2 | 32 | 7.5 | 11
32 | 33 | 11 | 32 | 7 3/4 | 11.5`,
      'jeans',
      '32/32',
    );

    expect(chart.fit).toEqual({ waist: 83.8, rise: 27.9, inseam: 81.3, hem: 19.7 });
    expect(chart.note).toContain('inches');
  });

  it('is read when it was copied with single spaces', () => {
    const chart = readChart(
      `Product dimensions
Size S M L
Length 68 70 72
Chest width 50 53 56`,
      'tee',
      'L',
    );

    expect(chart.fit).toEqual({ length: 72, chest: 56 });
  });

  it('is recognised as inches without saying so, because no chest measures 21 cm', () => {
    const chart = readChart('Size  Pit to pit  Length\nM  21  28\nL  22  29', 'tee', 'M');

    expect(chart.fit).toEqual({ chest: 53.3, length: 71.1 });
  });

  it('gives the way round for a waist that was measured flat', () => {
    const chart = readChart(
      'Item measurements cm\nSize | Waist (flat) | Inseam\n32 | 42 | 81',
      'chinos',
      '32',
    );

    expect(chart.fit).toEqual({ waist: 84, inseam: 81 });
  });

  it('gives half for a chest that was measured round', () => {
    const chart = readChart(
      'Garment measurements\nSize | Chest circumference | Length\nM | 112 cm | 74 cm',
      'shirt',
      'M',
    );

    expect(chart.fit).toEqual({ chest: 56, length: 74 });
  });

  it('says so when the size is not in it', () => {
    const chart = readChart(JUMPER_CHART, 'knit', 'XXL');

    expect(chart).toMatchObject({ kind: 'none', note: 'The chart has no size XXL.' });
  });

  it('is not used for shoes', () => {
    expect(readChart(JUMPER_CHART, 'boot', '43').fit).toEqual({});
  });
});

describe('a chart about bodies', () => {
  it.each([
    ['its heading says so', 'Body measurements\nSize | Chest | Waist\nM | 96-101 | 81-86'],
    ['it only has girths', 'Size | Chest | Waist | Hips\nM | 98 | 84 | 100'],
    ['it gives ranges, in German', 'Größe | Brust | Taille\nM | 94–102 | 82–90'],
  ])('gives no measurements and explains why, when %s', (_, text) => {
    const chart = readChart(text, 'shirt', 'M');

    expect(chart).toMatchObject({ kind: 'body', fit: {} });
    expect(chart.note).toContain('body');
  });

  it('is passed over when the page has one of the garment beside it', () => {
    const page = `<h2>Size guide</h2>
      <div><p>Body measurements</p><table>
        <tr><th>Size</th><th>Chest</th><th>Waist</th></tr>
        <tr><td>M</td><td>96-101</td><td>80-85</td></tr>
      </table></div>
      <div><p>Garment measurements, laid flat (cm / in)</p><table>
        <tr><th></th><th>S</th><th>M</th></tr>
        <tr><th>Chest</th><td>52 cm / 20.5 in</td><td>54 cm / 21.3 in</td></tr>
        <tr><th>Length</th><td>70 cm / 27.6 in</td><td>72 cm / 28.3 in</td></tr>
      </table></div>`;

    const chart = readChart(page, 'shirt', 'M', true);

    expect(chart).toMatchObject({ kind: 'garment', fit: { chest: 54, length: 72 } });
  });
});

describe('a size guide with many charts', () => {
  const GUIDE = `<title>Size guide</title>
    <ul><li><a href="#she">Ona</a></li><li><a href="#he">On</a></li></ul>
    <div id="she"><table>
      <tr><td colspan="4">T-shirt, koszule, spodnie</td></tr>
      <tr><th>Rozmiar</th><th>S</th><th>M</th><th>L</th></tr>
      <tr><th>Obwód klatki piersiowej (cm)</th><td>86</td><td>90</td><td>96</td></tr>
      <tr><th>Obwód w talii (cm)</th><td>68</td><td>72</td><td>78</td></tr>
    </table></div>
    <div id="he"><table>
      <tr><th>T-shirty/koszule</th><td colspan="2">M</td><td>L</td></tr>
      <tr><th>Spodnie tkane/jeansy</th><td>32</td><td>33</td><td>34</td></tr>
      <tr><td colspan="4">Wymiary ciała</td></tr>
      <tr><th>Obwód klatki piersiowej (cm)</th><td colspan="2">97-102</td><td>102-107</td></tr>
      <tr><th>Obwód w talii (cm)</th><td colspan="2">85-90</td><td>90-95</td></tr>
    </table></div>`;

  it('gives the body a size is for, from the part for men or for women', () => {
    expect(readChart(GUIDE, 'shirt', 'M', true, 'men').body).toEqual({ chest: [97, 102] });
    expect(readChart(GUIDE, 'shirt', 'M', true, 'women').body).toEqual({ chest: [90, 90] });
  });

  it('finds the size in a second row of sizes, below cells that span columns', () => {
    expect(readChart(GUIDE, 'jeans', '34', true, 'men').body).toEqual({ waist: [90, 95] });
  });

  it('goes by the heading above a table, and leaves other clothes and children out', () => {
    const chart = (heading: string) =>
      `<h3>${heading}</h3><table><tr><th>Size</th><th>S/48</th><th>M/50</th></tr>
      <tr><th>Waist</th><td>81</td><td>87</td></tr><tr><th>Hip</th><td>92</td><td>98</td></tr></table>`;

    const men = `<h2>Men</h2>${chart('Shirts')}${chart('Trousers').replace('87', '88')}`;

    expect(readChart(men, 'chinos', 'M', true, 'men').body).toMatchObject({ waist: [88, 88] });
    expect(readChart(chart('Underwear'), 'chinos', 'M', true, 'men').kind).toBe('none');
    expect(readChart(`<h2>Kids</h2>${chart('Trousers')}`, 'chinos', 'M', true).kind).toBe('none');
  });

  it('reads the measurements that a shop writes down for search engines', () => {
    const measure = (name: string, value: number) => ({ name, value, unitCode: 'CMT' });

    const product = {
      '@type': 'Product',
      size: [
        { name: '30/32', hasMeasurement: [measure('Waist Width', 40), measure('Inseam', 80)] },
        { name: '32/32', hasMeasurement: [measure('Inseam', 80), measure('Waist Width', 42.5)] },
      ],
    };

    const page = `<script type="application/ld+json">${JSON.stringify(product)}</script>`;
    const expected = { kind: 'garment', fit: { waist: 85, inseam: 80 } };

    expect(readChart(page, 'trousers', '32/32', true)).toMatchObject(expected);
    expect(readChart(page, 'trousers', '32', true)).toMatchObject(expected);
  });

  it('takes ranges for the body, whatever else the page says about the garment', () => {
    const page = `<div><p>Front rise: 28 cm</p><table><tr><th>Size</th><th>Bust</th><th>Waist</th></tr>
      <tr><td>M</td><td>34.5 - 35.5"</td><td>27 - 28"</td></tr></table></div>`;

    expect(readChart(page, 'knit', 'M', true).body).toEqual({ chest: [87.6, 90.2] });
  });

  it('turns inches into centimetres', () => {
    const inches =
      '<h1>Tops</h1><table><tr><th>Size</th><th>M</th><th>L</th></tr><tr><th>Chest (in.)</th><td>37.5 - 41</td><td>41 - 44</td></tr></table>';

    expect(readChart(inches, 'tee', 'M', true).body).toEqual({ chest: [95.3, 104.1] });
  });
});

describe('text without a table', () => {
  const ONE_SIZE = 'Measured flat, size M: chest 54 cm, length 71 cm';

  it('gives the measurements of the one size it describes', () => {
    expect(readChart(ONE_SIZE, 'tee', 'M').fit).toEqual({ chest: 54, length: 71 });
  });

  it('names its size when another one was asked for', () => {
    expect(readChart(ONE_SIZE, 'tee', 'L').note).toContain('size M');
  });

  it('gives nothing when it is about something else', () => {
    expect(readChart('Free delivery in 3 days', 'tee', 'M').kind).toBe('none');
  });

  it('stays unread without a key when the rules cannot read it', async () => {
    const withoutKey = { secrets: { has: () => false } } as unknown as AppContext;

    const chart = await readSizeChart(withoutKey, 'the chest is about fifty', 'tee', 'M');

    expect(chart.kind).toBe('none');
  });
});
