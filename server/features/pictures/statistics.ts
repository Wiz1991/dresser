const toSorted = (values: number[]) => [...values].sort((a, b) => a - b);

export function getMedian(values: number[]) {
  if (!values.length) {
    return 0;
  }

  const inOrder = toSorted(values);
  const middle = inOrder.length >> 1;
  return inOrder.length % 2 ? inOrder[middle] : (inOrder[middle - 1] + inOrder[middle]) / 2;
}

export function getQuantile(values: number[], share: number) {
  const inOrder = toSorted(values);
  return inOrder[Math.min(inOrder.length - 1, Math.floor(inOrder.length * share))] ?? 0;
}
