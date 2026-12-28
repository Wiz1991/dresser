const TURN = 40;

export const pause = (milliseconds: number) =>
  new Promise<void>(resolve => setTimeout(resolve, milliseconds));

export async function until(isSo: () => unknown) {
  for (let turn = 0; turn < 8000 / TURN; turn++) {
    if (await isSo()) {
      return;
    }

    await pause(TURN);
  }

  throw new Error('It did not happen');
}
