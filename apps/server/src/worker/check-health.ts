type Ask = () => Promise<Response>;

export async function checkHealth(ask: Ask) {
  const started = Date.now();

  try {
    const answer = await ask();

    if (!answer.ok) {
      throw new Error(`Komoda answered with ${answer.status}`);
    }

    console.log({ message: 'Komoda is up', komoda: 'up', ms: Date.now() - started });
  } catch (error) {
    console.error({ message: 'Komoda is down', komoda: 'down', err: String(error) });
  }
}
