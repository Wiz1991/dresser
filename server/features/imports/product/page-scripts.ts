import type { CheerioAPI } from 'cheerio';

const LONGEST_SCRIPT = 6e6;
const SHORTEST_SCRIPT = 80;
const SHORTEST_DATA = 60;

const ASSIGNMENT =
  /(?:(?:window\.|self\.|var |let |const )[\w.$[\]"']{2,60}\s*=\s*|=\s*function\s*\(\)\s*\{\s*return\s+)(?=[{[])/g;

const QUOTED_JSON = /=\s*'((?:\[\{|\{|\[)"(?:[^'\\]|\\.){60,}[\]}])'/g;

interface Budget {
  left: number;
}

export function* parseScriptData($: CheerioAPI): Generator<any> {
  const budget: Budget = { left: 3e7 };

  for (const script of $('script').toArray()) {
    const type = $(script).attr('type') ?? '';
    const code = $(script).text();
    if (code.length > LONGEST_SCRIPT || /ld\+json/.test(type)) {
      continue;
    }

    if (/json/.test(type)) {
      yield* parseJson(code);
    } else if (code.length >= SHORTEST_SCRIPT) {
      yield* getAssignedData(code, budget);
      yield* getQuotedData(code);
    }
  }
}

function parseJson(json: string): any[] {
  try {
    return [JSON.parse(json)];
  } catch {
    return [];
  }
}

function* getAssignedData(code: string, budget: Budget) {
  for (const match of code.matchAll(ASSIGNMENT)) {
    const start = match.index + match[0].length;
    const end = endOfValue(code, start, budget);
    if (end - start > SHORTEST_DATA) {
      yield* parseJson(code.slice(start, end + 1).replace(/:\s*undefined/g, ':null'));
    }
  }
}

function* getQuotedData(code: string) {
  for (const [, json] of code.matchAll(QUOTED_JSON)) {
    yield* parseJson(json.replace(/\\'/g, "'"));
  }
}

function endOfValue(code: string, start: number, budget: Budget) {
  let depth = 0;
  let quote = '';
  let at = start;

  for (; at < code.length && budget.left > 0; at++, budget.left--) {
    const char = code[at];

    if (quote) {
      if (char === '\\') {
        at++;
      } else if (char === quote) {
        quote = '';
      }
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '{' || char === '[') {
      depth++;
    } else if (char === '}' || char === ']') {
      depth--;

      if (!depth) {
        break;
      }
    }
  }

  return at;
}
