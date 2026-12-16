export function formatOfferValidityDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return '';
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
}

export function createOfferValidityText(value) {
  const date = formatOfferValidityDate(value);
  return date ? `Ofertas válidas até o dia ${date} ou enquanto durarem os estoques` : '';
}
