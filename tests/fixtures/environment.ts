import { afterEach } from 'vitest';

export function withEnv(variables: Record<string, string | undefined>) {
  for (const [name, value] of Object.entries(variables)) {
    if (!before.has(name)) {
      before.set(name, process.env[name]);
    }

    set(name, value);
  }
}

const before = new Map<string, string | undefined>();

const set = (name: string, value: string | undefined) => {
  if (value === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = value;
  }
};

afterEach(() => {
  for (const [name, value] of before) {
    set(name, value);
  }

  before.clear();
});
