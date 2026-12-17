import { PAGE, moveProduct } from '../a4/model.js';

export { PAGE, moveProduct };
export function getPriceTagPage(orientation = 'landscape') {
  return orientation === 'portrait' ? PAGE : { ...PAGE, width: PAGE.height, height: PAGE.width };
}
export const PRODUCT_LIMIT = 6;
export const LABEL_GAP = 20;

export function normalizePriceTagOffer(entry = {}) {
  const quantity = (value, fallback) => value === undefined ? fallback : String(value ?? '').slice(0, 3);
  return { offerType: entry.offerType === 'units' ? 'units' : 'price',
    payQuantity: quantity(entry.payQuantity, '1'), takeQuantity: quantity(entry.takeQuantity, '3'),
    bundlePrice: typeof entry.bundlePrice === 'string' ? entry.bundlePrice.slice(0, 16) : '' };
}

export function getUnitOffer(entry) {
  if (entry.offerType !== 'units') return null;
  const { payQuantity, takeQuantity } = normalizePriceTagOffer(entry);
  if (!/^[1-9]\d?$/.test(payQuantity) || !/^[1-9]\d?$/.test(takeQuantity)) return null;
  const pay = Number(payQuantity), take = Number(takeQuantity);
  return take > pay ? { pay, take, label: `PAGUE ${pay} • LEVE ${take}` } : null;
}

export function getPriceTagOfferError(entry) {
  return entry.offerType === 'units' && !getUnitOffer(entry)
    ? 'Informe quantidades inteiras de 1 a 99. A quantidade levada deve ser maior que a quantidade paga.' : '';
}

// Two columns by three rows. Unused positions stay blank; labels never change size.
export function getPriceTagSlots(count, orientation = 'landscape') {
  if (!Number.isInteger(count) || count < 0 || count > PRODUCT_LIMIT) {
    throw new RangeError('Selecione até 6 produtos para esta folha.');
  }
  const page = getPriceTagPage(orientation);
  const width = (page.width - page.margin * 2 - LABEL_GAP) / 2;
  const height = (page.height - page.margin * 2 - LABEL_GAP * 2) / 3;
  return Array.from({ length: count }, (_, index) => ({
    x: PAGE.margin + index % 2 * (width + LABEL_GAP),
    y: PAGE.margin + Math.floor(index / 2) * (height + LABEL_GAP), width, height, index,
  }));
}

export function addProduct(selection, product) {
  if (!Number.isSafeInteger(product?.id) || product.id <= 0 || !product.nome
    || selection.length >= PRODUCT_LIMIT || selection.some(entry => entry.product.id === product.id)) return selection;
  return [...selection, { product, price: '', originalPrice: '', ...normalizePriceTagOffer() }];
}

const text = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
export function normalizePriceTagDraft(value) {
  if (!value || typeof value !== 'object' || !Array.isArray(value.selection)) return null;
  const ids = new Set();
  const selection = value.selection.flatMap(entry => {
    const product = entry?.product;
    if (!Number.isSafeInteger(product?.id) || product.id <= 0 || !text(product.nome, 240) || ids.has(product.id)) return [];
    ids.add(product.id);
    return [{ product: { id: product.id, nome: text(product.nome, 240), subtitulo: text(product.subtitulo, 240),
      imagem_local_url: text(product.imagem_local_url, 2000) },
    price: text(entry.price, 16), originalPrice: text(entry.originalPrice, 16), label: text(entry.label, 120),
    ...normalizePriceTagOffer(entry) }];
  }).slice(0, PRODUCT_LIMIT);
  const background = value.background?.source === 'precificador' && value.background.arquivo ? {
    arquivo: text(value.background.arquivo, 240), source: 'precificador',
    nome: text(value.background.nome, 240), url: text(value.background.url, 2000),
  } : null;
  return { selection, title: text(value.title, 65), footer: text(value.footer, 160), validityDate: text(value.validityDate, 10),
    orientation: value.orientation === 'portrait' ? 'portrait' : 'landscape',
    includeImages: value.includeImages === true, backgroundMode: value.backgroundMode === 'soft' ? 'soft' : 'bands',
    background };
}
