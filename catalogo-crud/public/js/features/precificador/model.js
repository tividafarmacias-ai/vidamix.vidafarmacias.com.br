import { PAGE, moveProduct, draftProduct } from '../a4/model.js';

export { PAGE, moveProduct };
export function getPriceTagPage() { return { ...PAGE, width: PAGE.height, height: PAGE.width }; }
export const PRODUCT_LIMIT = 6;
export const LABEL_GAP = 20;
export const PRICE_TAG_LAYOUTS = Object.freeze([
  { id: 'one', count: 1, label: '1 por folha', description: 'Uma arte A4 paisagem para um produto.' },
  { id: 'three', count: 3, label: '3 por folha', description: 'Três etiquetas horizontais em faixas.' },
  { id: 'six', count: 6, label: '6 por folha', description: 'Seis etiquetas horizontais em duas colunas e três linhas.' },
]);
export const DEFAULT_PRICE_TAG_LAYOUT = 'six';

export function normalizePriceTagLayout(value) {
  return PRICE_TAG_LAYOUTS.some(layout => layout.id === value) ? value : DEFAULT_PRICE_TAG_LAYOUT;
}

export function getPriceTagLayoutCount(value) {
  return PRICE_TAG_LAYOUTS.find(layout => layout.id === normalizePriceTagLayout(value)).count;
}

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

// Each layout uses its own template geometry and stays landscape on A4.
export function getPriceTagSlots(count, layout = DEFAULT_PRICE_TAG_LAYOUT) {
  const sheetLayout = normalizePriceTagLayout(layout);
  if (!Number.isInteger(count) || count < 0 || count > getPriceTagLayoutCount(sheetLayout)) {
    throw new RangeError(`Selecione até ${getPriceTagLayoutCount(sheetLayout)} produto(s) para esta folha.`);
  }
  const page = getPriceTagPage();
  if (sheetLayout === 'one') {
    return [{ x: page.width * .035, y: page.height * .085, width: page.width * .67, height: page.height * .78, index: 0 }].slice(0, count);
  }
  if (sheetLayout === 'three') {
    const height = page.height / 3;
    return Array.from({ length: count }, (_, index) => ({ x: 0, y: index * height, width: page.width, height, index }));
  }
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
  const sheetLayout = normalizePriceTagLayout(value.sheetLayout);
  const layoutCount = getPriceTagLayoutCount(sheetLayout);
  const ids = new Set();
  const selection = value.selection.flatMap(entry => {
    const product = entry?.product;
    if (!Number.isSafeInteger(product?.id) || product.id <= 0 || !text(product.nome, 240) || ids.has(product.id)) return [];
    ids.add(product.id);
    return [{ product: draftProduct(product),
    price: text(entry.price, 16), originalPrice: text(entry.originalPrice, 16), label: text(entry.label, 120),
    ...normalizePriceTagOffer(entry) }];
  }).slice(0, layoutCount);
  const backgroundLayouts = Object.fromEntries(PRICE_TAG_LAYOUTS.map(({ id }) => {
    const asset = value.background?.layouts?.[id];
    return [id, asset?.arquivo && asset?.url ? { arquivo: text(asset.arquivo, 240), url: text(asset.url, 2000),
      thumbnail_url: text(asset.thumbnail_url, 2000) } : null];
  }));
  const background = value.background?.source === 'precificador' && text(value.background.id, 64)
    && Object.values(backgroundLayouts).every(Boolean) ? {
      id: text(value.background.id, 64), source: 'precificador', nome: text(value.background.nome, 240), layouts: backgroundLayouts,
    } : null;
  return { selection, title: text(value.title, 65), footer: text(value.footer, 160), validityDate: text(value.validityDate, 10),
    orientation: 'landscape', sheetLayout,
    includeImages: value.includeImages === true, backgroundMode: value.backgroundMode === 'soft' ? 'soft' : 'bands',
    background };
}
