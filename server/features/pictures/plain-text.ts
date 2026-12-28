export const toPlainText = (text = '', longest = 60) =>
  text
    .replace(/[^\p{L}\p{N} .,%'&/-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, longest);
