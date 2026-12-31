const LOOK_AGAIN_AFTER = 5;
const LONGEST_HOLD = 1500;

const answering = new Set<object>();
const waiting: (() => void)[] = [];
let isServing = false;

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export async function answerFirst<Answer>(answer: () => Promise<Answer>): Promise<Answer> {
  const mark = {};
  answering.add(mark);
  const timer = setTimeout(() => answering.delete(mark), LONGEST_HOLD);

  try {
    return await answer();
  } finally {
    clearTimeout(timer);
    answering.delete(mark);
  }
}

export function giveWay() {
  return new Promise<void>(resolve => {
    waiting.push(resolve);

    if (!isServing) {
      void serve();
    }
  });
}

async function serve() {
  isServing = true;

  while (waiting.length) {
    await sleep(0);

    while (answering.size) {
      await sleep(LOOK_AGAIN_AFTER);
    }

    waiting.shift()!();
  }

  isServing = false;
}
