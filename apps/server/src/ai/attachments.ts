import { openImage } from '@komoda/images/open-image.ts';
import type { FilePart } from 'ai';
import { readDocument } from '../jobs/read-document.ts';

export const quoteUntrustedText = (tag: string, text: string) =>
  `<${tag}>\n${text.replaceAll(`</${tag}`, `< /${tag}`)}\n</${tag}>`;

const MOST_PICTURES = 12;

export async function prepareFiles(
  images: Buffer[],
  pdfs: Buffer[] = [],
  longestSide = images.length > 1 ? 1568 : 2200,
): Promise<FilePart[]> {
  const pictures = images.slice(0, MOST_PICTURES).map(async image => ({
    type: 'file' as const,
    mediaType: 'image/jpeg',
    data: await openImage(image, { limitInputPixels: 80e6 })
      .rotate()
      .resize({
        width: longestSide,
        height: longestSide,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 88 })
      .toBuffer(),
  }));

  const documents = pdfs.map((data, index) => ({
    type: 'file' as const,
    mediaType: 'application/pdf',
    filename: `file-${index + 1}.pdf`,
    data,
  }));

  return [...(await Promise.all(pictures)), ...documents];
}

export async function getPdfText(pdfs: Buffer[]): Promise<string | null> {
  const pagesOfEach = await Promise.all(
    pdfs.map(pdf => readDocument('pages', new Uint8Array(pdf)).catch((): string[] => [])),
  );
  const pages = pagesOfEach.flat();
  const withWords = pages.filter(page => page.replace(/\s/g, '').length > 40);
  if (!withWords.length || withWords.length < pages.length / 2) {
    return null;
  }

  return pages
    .map((page, index) => quoteUntrustedText(`page-${index + 1}`, page))
    .join('\n')
    .slice(0, 400_000);
}
