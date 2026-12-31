export async function readPages(pdf: Uint8Array): Promise<string[]> {
  const { extractText, getDocumentProxy } = await import('unpdf');
  const { text } = await extractText(await getDocumentProxy(pdf), { mergePages: false });
  return text.slice(0, 600).map(page => page.slice(0, 20_000));
}

export async function readText(pdf: Uint8Array): Promise<string> {
  const { extractText } = await import('unpdf');
  const { text } = await extractText(pdf, { mergePages: true });
  return text.slice(0, 200_000);
}

export async function keepPages(pdf: Uint8Array, pages: number[]): Promise<Uint8Array> {
  const { PDFDocument } = await import('@cantoo/pdf-lib');
  const from = await PDFDocument.load(pdf, { password: '' } as object);
  const to = await PDFDocument.create();
  const indexes = pages.map(page => page - 1);

  for (const page of await to.copyPages(from, indexes)) {
    to.addPage(page);
  }

  return to.save();
}
