// Reads the programmes out of a manual.
// A wrong figure can ruin clothes, so the manual is read twice on its own, both readings are compared, and every figure is looked up on the page it is said to come from.

import { AppError } from '../../../../domain/fail.ts';
import { askAI } from '../../../ai/ask.ts';
import { quoteUntrustedText } from '../../../ai/attachments.ts';
import type { AppContext } from '../../../context.ts';
import { runInChildProcess } from '../../../jobs/child-process.ts';
import { CALLED, type MachineKind } from '../machine.ts';
import { Reading } from './manual-reader.schema.ts';
import { settle } from './merge-readings.ts';

const READING_RULES = `Read out every programme of the machine for an app that tells its owner exactly what to select. A wrong figure can shrink or ruin clothes: copy figures from the tables, never fill in what is usual for such machines.
For the machine:
- kg: its largest load for washing, or for drying when it only dries. dryKg: for a washer-dryer the largest load it dries, which is less than it washes. null for any other machine. temps: every temperature that can be selected, 0 for cold. spins: every spin speed that can be selected in rpm, 0 for no spin. Empty when the manual does not list them.
- drawerMain, drawerSoftener: the sign on the drawer compartment for the main wash detergent and for softener, such as "II" or "2". null when it is only a picture.
For each programme:
- name: exactly as printed on the machine's panel, in that language. When the manual shows the panel name and a translation, take the panel name.
- about: in your own words, a few words on what it is for.
- washes: false for rinse, spin, drain, drum cleaning, steam or refresh programmes without a wash, and for programmes that only dry.
- dries: true when it dries with heat, by itself or right after washing. A drying level or a drying time that is chosen on its own, such as "Cupboard dry", is a programme too: list each. false when drying can only be added to it.
- dryness: how dry it leaves things. iron: still a little damp, for ironing. cupboard: ready to put away, also when the manual says "dry" or "normal". extra: for thick or many-layered things. time: one chooses how long it runs. null when it does not dry.
- fabrics: only what the manual says it is for. cotton: robust cotton or linen. synthetic: easy-care, synthetics and blends. mixed: cotton and synthetics together. delicate: delicates, viscose, lace, satin. wool and silk only when they are named. hand: it is said to suit things labelled hand wash. dark, denim, shirts, sport, outdoor (waterproof, membrane), down, towels only when named.
- special: when the programme is made for one kind of thing only and not for ordinary laundry, that kind, such as shirts, dark, denim, sport, outdoor, down or towels. Its name usually says so. null for cotton, easy-care, mixed, delicate, quick and other general ones.
- action: verymild for wool, silk or hand-wash programmes; mild for easy-care, delicate, sportswear, outdoor and other gentle ones; normal for cotton and other full-strength programmes, also for quick ones unless they are called gentle. For a programme that dries it is the heat: mild when the manual says low temperature, low heat or gentle drying, verymild for wool, silk or finishing, normal for all others and whenever the manual does not say.
- temps: the temperatures that can be selected for it, 0 for cold. When only a maximum is given, leave it empty and give maxTemp.
- A range such as "cold - 40 - 60 °C" stands for every temperature of the machine from the first to the last: list them all when the manual says which the machine has, else only the printed ones. The same goes for spin speeds.
- maxSpin in rpm, maxKg in kg (without options that shorten the programme; for one that dries, the most it dries), minutes for its usual setting, for drying with that load. quick: a short programme for lightly soiled things.
- softener: false when the manual says not to use softener with it.
- page: the page of the manual its row is on.
- null for anything the manual does not say.
notes: up to 8 warnings of this manual that protect clothes, short and in your own words.`;

function explainPageNumbers({ pdf, pages }: { pdf?: unknown; pages?: number[] }) {
  if (pages) {
    return `The file holds pages ${pages.join(', ')} of the manual in this order. Give pages by these numbers.`;
  }
  return pdf
    ? 'Give pages as counted from the first page of the file.'
    : 'Give the number of the photo as page.';
}

const whatIsSent = (src: {
  pdf?: unknown;
  pages?: number[];
  brand: string;
  model: string;
  of?: MachineKind;
}) => {
  const source = src.pdf ? 'part of the manual' : 'a set of photos of the manual';
  const machine = quoteUntrustedText('machine', `${src.brand} ${src.model}`);

  return `This is ${source} of a ${CALLED[src.of ?? 'machine']}. ${machine}\n${explainPageNumbers(src)} If the manual covers several models, use what applies to this one.`;
};

// Which pages of a manual are worth reading. A whole one has a hundred, and the programmes stand on a few.
const WORDS =
  /cottons?\b|baumwolle|coton|katoen|cotone|algod|easy.?care|pflegeleicht|synth[eé]ti|sintetic|delicat|fein|wool|wolle|laine|\blana\b|silk|seide|soie|seta|mixed|\bmix\b|quick|express|rapid|eco\b|sport|jeans|shirts|hemden|dark|cupboard dry|iron dry|extra dry|schranktrocken|bügeltrocken|extratrocken|prêt à (?:ranger|repasser)|asciutto|kastdroog|strijkdroog/gi;
const LANG: Record<string, RegExp> = {
  en: /\b(the|and|with|for|your|of|is|laundry)\b/gi,
  de: /\b(und|der|die|das|mit|für|wäsche|nicht)\b/gi,
  fr: /\b(les|des|et|avec|pour|linge|une|dans)\b/gi,
  es: /\b(los|las|con|para|ropa|una|del)\b/gi,
  it: /\b(gli|con|per|della|bucato|sono|una)\b/gi,
  nl: /\b(het|een|met|voor|wasgoed|niet|van)\b/gi,
};
const getLang = (text: string) => {
  const n = Object.entries(LANG)
    .map(([key, re]) => [key, (text.match(re) ?? []).length] as const)
    .sort((a, b) => b[1] - a[1])[0];
  return n[1] >= 6 ? n[0] : '';
};
const figures = (text: string) => {
  const c = (re: RegExp, most: number) => Math.min(most, (text.match(re) ?? []).length);
  return (
    c(/\b(?:20|30|40|60|90|95)\s?°/g, 10) +
    c(/\d(?:[.,]\d)?\s?kg\b/gi, 8) * 1.5 +
    c(/\b\d{3,4}\s?(?:rpm|r\.p\.m|min-1|min⁻¹|u\/min|tr\/min|giri|t\/min)/gi, 8) * 1.5 +
    Math.min(10, new Set((text.match(WORDS) ?? []).map(w => w.toLowerCase())).size)
  );
};
/** The pages worth reading: programme tables first, then the drawer and how to prepare laundry. Counted from 1. Empty when the PDF holds pictures of pages instead of words. */
export function pagesFor(texts: string[], most = 18): number[] {
  if (texts.join('').length < texts.length * 80) {
    return [];
  }
  const langs = texts.map(getLang);
  const count = (l: string) => langs.filter(x => x === l).length;
  const lang =
    count('en') >= Math.min(6, texts.length / 4)
      ? 'en'
      : Object.keys(LANG).sort((a, b) => count(b) - count(a))[0];
  // a table has few ordinary words, so a page without a language belongs to its neighbours
  const mine = texts.map((_, i) => {
    for (let d = 0; d < 4; d++) {
      for (const k of [i - d, i + d]) {
        if (langs[k]) {
          return langs[k] === lang;
        }
      }
    }
    return true;
  });
  const score = texts.map((text, i) => (mine[i] ? figures(text) : 0));
  const top = Math.max(...score);
  const pick = new Set<number>();
  if (top < 8) {
    return [];
  }
  const best = [...score.keys()].sort((a, b) => score[b] - score[a]);
  for (const i of best) {
    if (pick.size >= most - 5 || score[i] < Math.max(8, top * 0.35)) {
      break;
    }
    pick.add(i);
  }
  for (const i of [...pick]) {
    for (const k of [i - 1, i + 1]) {
      if (pick.size < most - 4 && score[k] >= 6) {
        pick.add(k);
      }
    }
  }
  const TROUBLE =
    /troubleshoot|\bfaults?\b|störung|cause\/remedy|index\b|guasti|pannes?\b|averías/i;
  const also = (re: RegExp, n: number, least = 2) =>
    texts
      .map(
        (text, i) =>
          [
            i,
            mine[i] && !TROUBLE.test(text)
              ? new Set((text.match(re) ?? []).map(x => x.toLowerCase())).size +
                (text.match(re) ?? []).length / 20
              : 0,
          ] as const,
      )
      .filter(x => x[1] >= least)
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .forEach(([i]) => pick.size < most && pick.add(i));
  also(
    /compartment (?:[iv]+|[1-3]|[a-c])\b|main wash|pre-?wash|detergent (?:drawer|dispenser|compartment)|dispenser drawer|einspülkammer|waschmittelschublade|bac à (?:produits|lessive)|cassetto|cubeta/gi,
    3,
  );
  also(/spin speed|temperatures?\b|drehzahl|temperatur\b|essorage|centrifuga|centrifugado/gi, 2);
  also(
    /cupboard dry|iron dry|extra dry|tumble dry(?:ing)?|drying (?:programme|time|load)|schranktrocken|bügeltrocken|trockenprogramm|séchage|prêt à (?:ranger|repasser)|asciugatura|secado\b|kastdroog|droogprogramma/gi,
    3,
  );
  also(
    /inside out|zips?\b|zipper|laundry (?:net|bag)|care label|sort (?:the |your )?laundry|auf links|reißverschl|wäschenetz|à l.envers|fermetures/gi,
    2,
  );
  return [...pick].sort((a, b) => a - b).map(i => i + 1);
}

const MB = 1024 * 1024;

interface Source {
  pdf?: Buffer;
  photos?: Buffer[];
  brand: string;
  model: string;
  of?: MachineKind;
}
interface OneReading extends Source {
  /** The pages of the manual that are in the file, when it is not all of them. */
  pages?: number[];
  isSecond: boolean;
}
const readOnce = (context: AppContext, source: OneReading) =>
  askAI(context, {
    what: 'read-manual',
    job: 'think',
    effort: source.isSecond ? 'medium' : 'high',
    maxTokens: 16_000,
    system: READING_RULES,
    text: whatIsSent(source),
    ...(source.pdf ? { pdfs: [source.pdf] } : { images: source.photos }),
    schema: Reading,
  });

/** The whole reading: pages picked, read twice, compared. */
export async function readManual(context: AppContext, src: Source, step: (text: string) => void) {
  let texts: string[] | undefined;
  let pages: number[] | undefined;
  let pdf = src.pdf;
  if (pdf) {
    texts = await runInChildProcess('pages', new Uint8Array(pdf));
    const found = pagesFor(texts);
    const isTooLong = texts.length > 90 || pdf.length > 20 * MB;
    if (found.length) {
      pages = found;
    } else if (isTooLong) {
      pages = Array.from({ length: Math.min(texts.length, 60) }, (_, index) => index + 1);
    }
    if (pages) {
      pdf = Buffer.from(await runInChildProcess('cut', new Uint8Array(pdf), pages));
      if (pdf.length > 20 * MB) {
        throw new AppError(413, 'too_big', 'This manual is too big to read');
      }
    }
    if (!found.length && texts.join('').length < texts.length * 80) {
      texts = undefined; // photographed pages
    }
    step(pages ? `Reading ${pages.length} pages` : 'Reading');
  }
  const [a, b] = await Promise.all(
    [false, true].map(isSecond => readOnce(context, { ...src, pdf, pages, isSecond })),
  );
  const got = settle(a, b, texts);
  if (!got.programmes.some(programme => programme.use === (src.of === 'dryer' ? 'dry' : 'wash'))) {
    throw new AppError(422, 'no_programmes', 'No programmes found in this manual');
  }
  return { ...got, count: texts?.length ?? src.photos?.length };
}
