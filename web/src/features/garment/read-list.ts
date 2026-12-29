export function readList(text: string, most: number, longest: number) {
  const words = text.split(',').map(word => word.trim().slice(0, longest));
  return [...new Set(words.filter(Boolean))].slice(0, most);
}
