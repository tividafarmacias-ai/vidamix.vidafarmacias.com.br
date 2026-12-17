export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const A4_DPI = 300;
export const A4_WIDTH = Math.round(A4_WIDTH_MM / 25.4 * A4_DPI);
export const A4_HEIGHT = Math.round(A4_HEIGHT_MM / 25.4 * A4_DPI);
export const PRODUCT_LIMIT = 20;
// Drawing coordinates: five units per millimetre, independent of preview/export resolution.
export const PAGE = Object.freeze({ width: 1050, height: 1485, margin: 35 });
export const CONTENT = Object.freeze({ x: 52, y: 328, width: 946, height: 1007 });
export const LAYOUTS = Object.freeze([
  { id: 'vitrine', name: 'Vitrine', description: 'Uma grade equilibrada para todas as ofertas.' },
  { id: 'destaque', name: 'Grande destaque', description: 'O primeiro produto abre a página em uma faixa ampla.' },
  { id: 'dupla', name: 'Dupla de impacto', description: 'Os dois primeiros produtos ganham espaço especial.' },
  { id: 'faixas', name: 'Faixas', description: 'Ofertas lado a lado, em linhas de leitura rápida.' },
]);

function grid(count, area, columns, gap = 12, offset = 0) {
  if (!count) return [];
  const rows = Math.ceil(count / columns);
  const height = (area.height - gap * (rows - 1)) / rows;
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns);
    const cells = Math.min(columns, count - row * columns);
    const width = (area.width - gap * (cells - 1)) / cells;
    return { x: area.x + (index % columns) * (width + gap), y: area.y + row * (height + gap),
      width, height, index: index + offset, featured: false, horizontal: false };
  });
}

export function getLayoutSlots(layout, count, area = CONTENT) {
  if (!Number.isInteger(count) || count < 0 || count > PRODUCT_LIMIT) throw new RangeError('Selecione de 1 a 20 produtos.');
  if (!count) return [];
  const columns = count <= 2 ? count : count <= 4 ? 2 : count <= 12 ? 3 : 4;
  if (layout === 'faixas') return grid(count, area, count === 1 ? 1 : 2, 10)
    .map(slot => ({ ...slot, horizontal: true }));
  if (layout === 'destaque' || layout === 'dupla') {
    const featuredCount = Math.min(count, layout === 'dupla' ? 2 : 1);
    const remaining = count - featuredCount;
    const height = !remaining ? area.height : count > 12 ? 238 : 300;
    const head = grid(featuredCount, { ...area, height }, featuredCount, 14)
      .map(slot => ({ ...slot, featured: true, horizontal: layout === 'destaque' }));
    return [...head, ...grid(remaining, { ...area, y: area.y + height + 16,
      height: area.height - height - 16 }, remaining <= 2 ? remaining : remaining <= 9 ? 3 : 4, 12, featuredCount)];
  }
  return grid(count, area, columns);
}

export function addProduct(selection, product) {
  if (!Number.isSafeInteger(product?.id) || product.id <= 0 || !product.nome || !product.imagem_local_url
    || selection.length >= PRODUCT_LIMIT || selection.some(item => item.product.id === product.id)) return selection;
  return [...selection, { product, price: '', originalPrice: '' }];
}

export function moveProduct(selection, id, direction) {
  const index = selection.findIndex(item => item.product.id === id);
  const target = index + direction;
  if (![-1, 1].includes(direction) || index < 0 || target < 0 || target >= selection.length) return selection;
  const result = [...selection];
  [result[index], result[target]] = [result[target], result[index]];
  return result;
}

const text = (value, limit) => typeof value === 'string' ? value.slice(0, limit) : '';
// Optional catalogue fields travel with the product when an artwork changes format.
export function draftProduct(product) {
  const result = { id: product.id, nome: text(product.nome, 240), subtitulo: text(product.subtitulo, 240),
    imagem_local_url: text(product.imagem_local_url, 2000) };
  for (const key of ['fabricante', 'ean', 'principio_ativo']) if (typeof product[key] === 'string') result[key] = product[key].slice(0, 240);
  if (typeof product.produto_destaque === 'boolean' || typeof product.produto_destaque === 'number') result.produto_destaque = product.produto_destaque;
  return result;
}
export function normalizeA4Draft(value) {
  if (!value || typeof value !== 'object' || !Array.isArray(value.selection)) return null;
  const ids = new Set();
  const selection = value.selection.flatMap(entry => {
    const product = entry?.product;
    if (!Number.isSafeInteger(product?.id) || product.id <= 0 || !text(product.nome, 240)
      || !text(product.imagem_local_url, 2000) || ids.has(product.id)) return [];
    ids.add(product.id);
    return [{ product: draftProduct(product),
    price: text(entry.price, 16), originalPrice: text(entry.originalPrice, 16), label: text(entry.label, 120) }];
  }).slice(0, PRODUCT_LIMIT);
  const source = value.background?.source === 'stories' ? 'stories' : 'feed';
  return { selection, layout: LAYOUTS.some(item => item.id === value.layout) ? value.layout : 'vitrine',
    title: text(value.title, 65), footer: text(value.footer, 160), validityDate: text(value.validityDate, 10),
    twoUp: value.twoUp === true,
    backgroundMode: value.backgroundMode === 'soft' ? 'soft' : 'bands',
    background: value.background?.arquivo && source === 'feed' && !text(value.background.url, 2000).includes('/story-backgrounds/') ? { arquivo: text(value.background.arquivo, 240),
      source, nome: text(value.background.nome, 240), url: text(value.background.url, 2000) } : null };
}
