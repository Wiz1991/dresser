interface Tries {
  count: number;
  until: number;
}

export class TryCounter {
  #byKey = new Map<string, Tries>();
  #most: number;
  #window: number;

  constructor(most: number, window: number) {
    this.#most = most;
    this.#window = window;
  }

  begin(key: string): boolean {
    const now = Date.now();

    for (const [other, { until }] of this.#byKey) {
      if (until < now) {
        this.#byKey.delete(other);
      }
    }

    const tries = this.#byKey.get(key) ?? { count: 0, until: now + this.#window };
    if (tries.count >= this.#most) {
      return false;
    }

    tries.count++;
    this.#byKey.set(key, tries);
    return true;
  }

  forget(key: string) {
    this.#byKey.delete(key);
  }
}
