// Looks for the manual of a machine on the web. What it finds is only an address: fetch-manual.ts gets the PDF and checks that it names the model.

import { z } from 'zod';
import { ask } from '../../ai/ask.ts';
import { quoted } from '../../ai/attachments.ts';
import type { Dresser } from '../../context.ts';
import { CALLED, type Which } from './machine.ts';

const findingRules = (
  of: Which,
) => `Find the instruction manual (user manual, operating instructions) of a ${CALLED[of]}.
- Best is the PDF itself on the maker's own site, then the maker's support page for this model, then a library of manuals. No shops, forums, videos, spare parts, installation leaflets, energy labels or quick guides.
- exact: true only when the result itself names this model number or a version of it that differs only in colour or country.
- Prefer English. Another language is fine when there is no English one.
- Give only addresses that came up in your search, best first. An empty list is a good answer when there is nothing.
- series: true when this is the name of a whole range and not one model number, such as "Serie 6", "W1" or "EcoBubble". Machines of one range have different programmes, so do not choose one of them.
- models: only for a series: the exact model numbers in it that came up in your search, those sold in this country first, eight at most. Otherwise empty.`;

const Manuals = z.object({
  manuals: z
    .array(
      z.object({
        title: z.string().max(200),
        url: z.string().max(2000),
        exact: z.boolean(),
        language: z.string().max(40).nullable(),
      }),
    )
    .max(8),
  series: z.boolean(),
  models: z.array(z.string().max(60)).max(60),
});

const MOST_MODELS = 8;
interface FoundManuals {
  manuals: { title: string; url: string; exact: boolean }[];
  /** Exact models to choose from, when what was typed is a whole series: "PerfectCare 600". Empty when it is one model. */
  models: string[];
}

/** An address without what differs between two ways to write it. */
function keyOf(url: string): string {
  if (!URL.canParse(url)) {
    return url;
  }
  const { hostname, pathname, search } = new URL(url);
  return hostname.replace(/^www\./, '') + pathname.replace(/\/$/, '') + search;
}

/** Looks for the manual on the web. Only addresses the search really returned come back. Some services search without saying what they found: then an address counts as a guess, and the PDF behind it has to name the model (see machine-job.ts). */
export async function findManuals(
  r: Dresser,
  brand: string,
  model: string,
  of: Which = 'machine',
): Promise<FoundManuals> {
  const listed = new Set<string>();
  const a = await ask(r, {
    what: 'find-manual',
    job: 'think',
    system: findingRules(of),
    text: quoted('machine', `${brand} ${model}`),
    schema: Manuals,
    web: {
      maxUses: 6,
      country: r.store.settings().country,
      listed: url => {
        listed.add(keyOf(url));
      },
    },
  });
  const isSilent = !listed.size;
  const manuals = a.manuals
    .filter(m => /^https?:\/\//i.test(m.url) && (isSilent || listed.has(keyOf(m.url))))
    .map(({ title, url, exact }) => ({ title, url, exact: exact && !isSilent }))
    .sort((a, b) => +b.exact - +a.exact);
  return { manuals, models: a.series ? [...new Set(a.models)].slice(0, MOST_MODELS) : [] };
}
