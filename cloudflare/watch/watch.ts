const PATIENCE = 20_000;
const PAUSE = 15_000;

async function open(address: string) {
  const answer = await fetch(address, {
    headers: { 'cache-control': 'no-cache' },
    signal: AbortSignal.timeout(PATIENCE),
  });

  if (!answer.ok) {
    throw new Error(`Komoda answered with ${answer.status}`);
  }

  const { ok } = (await answer.json()) as { ok?: boolean };

  if (!ok) {
    throw new Error('Komoda did not say that it is well');
  }
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export async function watch(address: string, pause = PAUSE) {
  const started = Date.now();

  try {
    await open(address).catch(async () => {
      await wait(pause);
      await open(address);
    });

    console.log({ message: 'Komoda is up', komoda: 'up', ms: Date.now() - started });
  } catch (error) {
    console.error({ message: 'Komoda is down', komoda: 'down', err: String(error) });
  }
}
