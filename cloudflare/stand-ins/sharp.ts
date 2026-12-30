import { askHome } from '../ask-home.ts';

const ENDS = ['toBuffer', 'metadata', 'stats'];

function sharp(...start: unknown[]) {
  return record(start, []);
}

function record(start: unknown[], steps: [string, unknown[]][]): any {
  return new Proxy(
    {},
    {
      get: (_, name: string) => {
        if (name === 'then') {
          return undefined;
        }

        if (name === 'clone') {
          return () => record(start, [...steps]);
        }

        if (ENDS.includes(name)) {
          return (...args: unknown[]) => askHome('sharp', { start, steps, end: [name, args] });
        }

        return (...args: unknown[]) => record(start, [...steps, [name, args]]);
      },
    },
  );
}

sharp.cache = () => {};
sharp.concurrency = () => {};
export default sharp;
