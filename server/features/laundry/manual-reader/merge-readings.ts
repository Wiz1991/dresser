// Two readings of the same manual become one. Where they differ the gentler figure counts and the person is asked to check it.
import type { Action, Dryness, Machine, Programme } from '../../../../domain/types.ts';
import type { Read } from './manual-reader.schema.ts';

export const same = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
const eq = (a: number[], b: number[]) => a.length === b.length && a.every(x => b.includes(x));
const RANK: Action[] = ['normal', 'mild', 'verymild'];
const DAMP: Dryness[] = ['iron', 'cupboard', 'time', 'extra'];
const list = (a: number[], lo: number, hi: number) =>
  [...new Set(a.filter(n => Number.isFinite(n) && (n === 0 || (n >= lo && n <= hi))))].sort(
    (x, y) => x - y,
  );
/** What a programme does, from both readings. When they do not agree that it only washes, it is never used as a wash; when they do not agree that it dries, it is not used at all. */
function getUse(
  p: Read['programmes'][number],
  q: Read['programmes'][number] | undefined,
  whole: unknown,
): Programme['use'] {
  const washes = p.washes && (q?.washes ?? true);
  const one = p.dries || !!q?.dries;
  const both = p.dries && (q?.dries ?? true);
  if (both && !p.washes && !q?.washes) {
    return 'dry';
  }
  if (!whole || !washes) {
    return 'other';
  }
  if (one) {
    return 'washdry';
  }
  return 'wash';
}
/** Two readings become one. Agreement counts only when the figure is really on the page. */
export function settle(
  a: Read,
  b: Read,
  texts?: string[],
): Pick<Machine, 'kg' | 'dryKg' | 'spins' | 'drawer' | 'programmes' | 'notes'> {
  const low = (x?: number | null, y?: number | null) =>
    x && y ? Math.min(x, y) : x || y || undefined;
  const kg = low(a.kg, b.kg);
  const dryKg = low(a.dryKg, b.dryKg);
  const both = (x: number[], y: number[]) => (y.length ? x.filter(n => y.includes(n)) : x);
  const all = list(
    [
      ...both(a.temps, b.temps),
      ...a.programmes.flatMap(programme =>
        programme.temps.filter(temp => b.programmes.some(q => q.temps.includes(temp))),
      ),
    ],
    15,
    95,
  );
  const spins = list(both(a.spins, b.spins), 100, 2000);
  const near = (p?: number | null) =>
    texts && p ? [p - 2, p - 1, p].map(i => texts[i] ?? '').join('\n') : '';
  const out: Programme[] = [];
  const used = new Set<string>();
  // tables print a range by its ends and the setting in the middle: whatever the machine has in between can be selected as well, and is cooler than what is allowed
  const between = (t: number[]) =>
    t.length > 1 ? list([...t, ...all.filter(x => x > t[0] && x < t.at(-1)!)], 15, 95) : t;
  const getTemps = (p: Read['programmes'][number]) => {
    const t = between(list(p.temps, 15, 95));
    if (!t.length && !p.maxTemp && p.washes && /\b40\s?[-–/]\s?60\b/.test(p.name)) {
      return [
        40,
      ]; /* by law this programme is for cotton labelled 40° or 60°, and has no other setting */
    }
    if (t.length) {
      if (p.maxTemp) {
        return t.filter(x => x <= p.maxTemp!);
      }
      return t;
    }
    if (p.maxTemp) {
      if (all.filter(x => x <= p.maxTemp!).length) {
        return all.filter(x => x <= p.maxTemp!);
      }
      return [p.maxTemp];
    }
    return [];
  };
  for (const programme of a.programmes) {
    const key = same(programme.name);
    if (!key || out.some(o => same(o.name) === key)) {
      continue;
    }
    const q =
      b.programmes.find(x => same(x.name) === key) ??
      b.programmes.find(
        x =>
          !a.programmes.some(y => same(y.name) === same(x.name)) &&
          x.page === programme.page &&
          Math.min(same(x.name).length, key.length) > 3 &&
          (same(x.name).includes(key) || key.includes(same(x.name))),
      );
    const text = near(programme.page);
    const flatText = same(text);
    const unsure = new Set<Programme['unsure'][number]>();
    const printed = !text || flatText.includes(key);
    if (q) {
      used.add(same(q.name));
    }
    if (!q && text && !printed) {
      continue; // only one reading saw it, and it is not on that page
    }
    if (!q || !printed) {
      unsure.add('name');
    }
    const has = (n: number | undefined, unit: RegExp) =>
      !text ||
      n === undefined ||
      (new RegExp(`(?<![\\d.,])${String(n).replace('.', '[.,]')}(?![\\d])`).test(text) &&
        unit.test(text));
    const ta = getTemps(programme);
    const tb = q ? getTemps(q) : ta;
    const temps = tb.length ? ta.filter(t => tb.includes(t)) : ta;
    const hot = temps.length ? Math.max(...temps) : undefined;
    if ((q && !eq(ta, tb)) || (hot && !has(hot, /°|cold|kalt/i))) {
      unsure.add('temps');
    }
    const spin = low(programme.maxSpin, q?.maxSpin);
    const kgs = low(programme.maxKg, q?.maxKg);
    if ((q && (programme.maxSpin ?? 0) !== (q.maxSpin ?? 0)) || !has(spin, /./)) {
      unsure.add('spin');
    }
    if ((q && (programme.maxKg ?? 0) !== (q.maxKg ?? 0)) || !has(kgs, /kg/i)) {
      unsure.add('kg');
    }
    // what decides over fine things needs both readings
    const fabrics = q
      ? programme.fabrics.filter(fabric => q.fabrics.includes(fabric))
      : programme.fabrics;
    const action = RANK[Math.min(RANK.indexOf(programme.action), q ? RANK.indexOf(q.action) : 2)];
    const fine = (x: Read['programmes'][number]) =>
      x.fabrics
        .filter(fabric => ['wool', 'silk', 'delicate', 'hand', 'down', 'outdoor'].includes(fabric))
        .sort()
        .join();
    if (q && (fine(programme) !== fine(q) || programme.action !== q.action)) {
      unsure.add('fabrics');
    }
    const special = programme.special ?? q?.special ?? undefined;
    if (q && (programme.special ?? null) !== (q.special ?? null)) {
      unsure.add('fabrics');
    }
    // drying needs both readings. One that only one of them says dries must not be taken for a plain wash
    const use = getUse(programme, q, temps.length || fabrics.length);
    const dries = use === 'dry' || use === 'washdry';
    const level =
      programme.dryness && q?.dryness
        ? DAMP[Math.min(DAMP.indexOf(programme.dryness), DAMP.indexOf(q.dryness))]
        : (programme.dryness ?? q?.dryness ?? undefined);
    if (q && (programme.dries !== q.dries || programme.washes !== q.washes)) {
      unsure.add('fabrics');
    }
    if (use === 'dry' && !fabrics.length) {
      unsure.add('fabrics');
    }
    if (dries && ((q && programme.dryness !== q.dryness) || !level)) {
      unsure.add('level');
    }
    const minutes =
      programme.minutes && q?.minutes
        ? Math.max(programme.minutes, q.minutes)
        : (programme.minutes ?? q?.minutes ?? undefined);
    out.push({
      id: `${key.slice(0, 30)}-${out.length + 1}`,
      name: programme.name.trim(),
      use,
      fabrics,
      ...(special && { special }),
      action,
      temps: use === 'dry' ? [] : temps,
      ...(spin !== undefined && use !== 'dry' && { spin }),
      ...(dries && level && { level }),
      ...(kgs && { kg: kgs }),
      ...(minutes && minutes > 4 && minutes < 600 && { minutes: Math.round(minutes) }),
      ...((programme.quick || q?.quick) && { quick: true }),
      ...((programme.softener === false || q?.softener === false) && { softener: false }),
      ...(programme.about && { about: programme.about }),
      ...(programme.page && { page: programme.page }),
      unsure: [...unsure],
      by: 'manual',
    });
  }
  // seen only the second time: kept when the name is on its page, to be checked
  for (const programme of b.programmes) {
    const key = same(programme.name);
    const text = near(programme.page);
    if (
      !key ||
      used.has(key) ||
      out.some(o => same(o.name) === key) ||
      !text ||
      !same(text).includes(key)
    ) {
      continue;
    }
    const t = getTemps(programme);
    out.push({
      id: `${key.slice(0, 30)}-${out.length + 1}`,
      name: programme.name.trim(),
      use: getUse(programme, programme, true),
      fabrics: programme.fabrics,
      ...(programme.special && { special: programme.special }),
      action: programme.action,
      temps: t,
      ...(programme.maxSpin &&
        !(programme.dries && !programme.washes) && { spin: programme.maxSpin }),
      ...(programme.dries && programme.dryness && { level: programme.dryness }),
      ...(programme.maxKg && { kg: programme.maxKg }),
      ...(programme.minutes && { minutes: programme.minutes }),
      ...(programme.quick && { quick: true }),
      ...(programme.softener === false && { softener: false }),
      ...(programme.about && { about: programme.about }),
      ...(programme.page && { page: programme.page }),
      unsure:
        programme.dries && !programme.washes
          ? ['name', 'kg', 'fabrics', 'level']
          : ['name', 'temps', 'spin', 'kg', 'fabrics'],
      by: 'manual',
    });
  }
  const agree = <K extends 'drawerMain' | 'drawerSoftener'>(k: K) =>
    a[k] && b[k] && same(a[k]!) === same(b[k]!) ? a[k]!.trim() : undefined;
  return {
    ...(kg && kg > 2 && kg < 30 && { kg }),
    ...(dryKg && dryKg > 0.5 && dryKg < 30 && (!kg || dryKg <= kg) && { dryKg }),
    spins,
    drawer: {
      ...(agree('drawerMain') && { main: agree('drawerMain') }),
      ...(agree('drawerSoftener') && { softener: agree('drawerSoftener') }),
    },
    programmes: out,
    notes: a.notes.map(note => ({ text: note.text, ...(note.page && { page: note.page }) })),
  };
}
