const MOST_BYTES = 12 * 2 ** 20;

const waiting: { size: number; enter: () => void }[] = [];
let taken = 0;

export async function waitForMemory<Answer>(size: number, work: () => Promise<Answer>) {
  await new Promise<void>(enter => {
    waiting.push({ size, enter });
    letIn();
  });

  try {
    return await work();
  } finally {
    taken -= size;
    letIn();
  }
}

function letIn() {
  while (waiting.length && (!taken || taken + waiting[0].size <= MOST_BYTES)) {
    const { size, enter } = waiting.shift()!;
    taken += size;
    enter();
  }
}
