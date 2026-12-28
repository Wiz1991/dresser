export function readNumber(text: string): number | undefined {
  const written = text.replace(/[^\d.,-]/g, '').replace(/^[.,]+(?!\d)|[.,]+$/g, '');
  const marks = written.match(/[.,]/g) ?? [];
  const last = marks.at(-1);
  const isSplit = marks.length > 1 && marks.every(mark => mark === last);
  const cut = isSplit || !last ? written.length : written.lastIndexOf(last);
  const whole = written.slice(0, cut).replace(/[.,]/g, '');
  const number = Number.parseFloat(`${whole}.${written.slice(cut + 1)}`);
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

export function readPrice(text: string): number | undefined {
  const isThousands = /^\D*[1-9]\d{0,2}[.,]\d{3}\D*$/.test(text);
  return readNumber(isThousands ? text.replace(/[.,]/g, '') : text);
}
