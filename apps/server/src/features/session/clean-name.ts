const INVISIBLE =
  /(?![\u200c\u200d\ufe0e\ufe0f\u{e0020}-\u{e007f}])[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\u2800]/gu;
const HAS_VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;

export function cleanName(name: string): string {
  const visible = name
    .replace(/\s/g, ' ')
    .replace(INVISIBLE, '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ');

  return HAS_VISIBLE.test(visible) ? visible.replace(/^[\u200c\u200d]+|[\u200c\u200d]+$/g, '') : '';
}
