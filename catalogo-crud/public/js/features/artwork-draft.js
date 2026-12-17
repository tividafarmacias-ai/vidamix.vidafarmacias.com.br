import { PRODUCT_LIMIT, INDOOR_DURATION_TIERS, DEFAULT_INDOOR_DURATION } from './indoor/model.js';
import { normalizeA4Draft } from './a4/model.js';
import { normalizePriceTagDraft } from './precificador/model.js';

const PREFIX = 'vidamix:artwork-draft:v1:';
const FORMATS = new Set(['stories', 'feed', 'indoor-h', 'a4', 'precificador']);
const text = (value, limit = Number.MAX_SAFE_INTEGER) => typeof value === 'string' ? value.slice(0, limit) : '';
const record = value => value && typeof value === 'object' && !Array.isArray(value);

function product(value) {
  if (!record(value) || !Number.isSafeInteger(value.id) || value.id <= 0 || !text(value.nome)) return null;
  return Object.fromEntries(['id', 'nome', 'subtitulo', 'fabricante', 'ean', 'imagem_local_url',
    'principio_ativo', 'produto_destaque'].filter(key => Object.hasOwn(value, key)).map(key => [key, value[key]]));
}

function background(value) {
  if (!record(value) || (!text(value.arquivo) && !text(value.url))) return null;
  return { arquivo: text(value.arquivo), url: text(value.url), nome: text(value.nome) };
}

const point = value => record(value) && ['x', 'y', 'width'].every(key => Number.isFinite(value[key]))
  ? { x: value.x, y: value.y, width: value.width } : null;

// Manual positions of Stories/Feed. They are reapplied only to the same product images.
function layout(value) {
  if (!record(value)) return null;
  const result = { primary: text(value.primary, 2000), secondary: text(value.secondary, 2000), anchored: value.anchored === true };
  for (const key of ['product', 'productSecondary', 'details', 'detailsSecondary', 'freeText']) result[key] = point(value[key]);
  return result.product || result.freeText ? result : null;
}

export function normalizeArtworkDraft(format, value) {
  if (!record(value)) return null;
  if (format === 'a4') return normalizeA4Draft(value);
  if (format === 'precificador') return normalizePriceTagDraft(value);
  if (format === 'indoor-h') {
    if (!Array.isArray(value.selection)) return null;
    const campaignBatch = value.campaignBatch === true;
    const selectionLimit = campaignBatch && Number.isSafeInteger(value.selectionLimit)
      ? Math.min(2000, Math.max(PRODUCT_LIMIT, value.selectionLimit)) : PRODUCT_LIMIT;
    const ids = new Set();
    const selection = value.selection.flatMap(entry => {
      const item = product(entry?.product);
      if (!item || ids.has(item.id)) return [];
      ids.add(item.id);
      return [{ product: item, price: text(entry.price), originalPrice: text(entry.originalPrice),
        duration: INDOOR_DURATION_TIERS.includes(entry.duration) ? entry.duration : DEFAULT_INDOOR_DURATION }];
    }).slice(0, selectionLimit);
    return { selection, background: background(value.background), campaignBatch, selectionLimit,
      campaignBackgroundFile: text(value.campaignBackgroundFile), validityDate: text(value.validityDate, 10) };
  }
  const compositionMode = ['single', 'two-products', 'combo'].includes(value.compositionMode) ? value.compositionMode : 'single';
  return {
    compositionMode, compositionChosen: value.compositionChosen === true,
    selectedProduct: product(value.selectedProduct),
    secondaryProduct: compositionMode === 'single' ? null : product(value.secondaryProduct),
    selectedBackground: background(value.selectedBackground), backgroundChosen: value.backgroundChosen === true,
    price: text(value.price), secondaryPrice: text(value.secondaryPrice),
    originalPrice: text(value.originalPrice), secondaryOriginalPrice: text(value.secondaryOriginalPrice),
    useOriginalPrice: value.useOriginalPrice === true, freeText: text(value.freeText),
    validityDate: text(value.validityDate, 10), layout: layout(value.layout),
  };
}

// Set while the page is replaced by another page of the artwork: the editor being left must not
// write its old state over the page that is about to open.
let locked = false;
export function lockArtworkDrafts() { locked = true; }

export function artworkDraftSource(search = '') {
  const params = new URLSearchParams(search);
  return ['productId', 'campaignId', 'selection'].map(key => params.get(key) || '').join('|');
}

// Keep URLs and editable data only; decoded images, canvases and requests never enter storage.
export function createArtworkDraftStore(format, { search = '', storage } = {}) {
  if (!FORMATS.has(format)) throw new Error('Formato de arte inválido.');
  const key = PREFIX + format;
  const source = artworkDraftSource(search);
  let lastSaved;
  return {
    load() {
      try {
        const saved = JSON.parse((storage ?? globalThis.localStorage).getItem(key));
        if (saved?.version !== 1 || (source !== '||' && saved.source !== source)) return null;
        return normalizeArtworkDraft(format, saved.data);
      } catch { return null; }
    },
    save(state) {
      if (locked) return false;
      try {
        const data = normalizeArtworkDraft(format, state);
        if (!data) return false;
        const serialized = JSON.stringify({ version: 1, source, data });
        if (serialized === lastSaved) return true;
        (storage ?? globalThis.localStorage).setItem(key, serialized);
        lastSaved = serialized;
        return true;
      } catch {
        // A blocked or full storage must not prevent editing or exporting.
        return false;
      }
    },
  };
}

// Direct access for pages and format conversion. Each editor keeps owning its
// live draft; these helpers only move complete, normalized page snapshots.
export function readArtworkDraft(format, storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(PREFIX + format));
    if (saved?.version !== 1) return null;
    const data = normalizeArtworkDraft(format, saved.data);
    return data ? { source: typeof saved.source === 'string' ? saved.source : '||', data } : null;
  } catch { return null; }
}

export function writeArtworkDraft(format, data, source = '||', storage = globalThis.localStorage) {
  const normalized = normalizeArtworkDraft(format, data ?? {});
  if (!normalized) return false;
  try {
    storage.setItem(PREFIX + format, JSON.stringify({ version: 1, source, data: normalized }));
    return true;
  } catch { return false; }
}

// Asset URLs can change when a background is updated; its file name is stable.
export function findDraftBackground(backgrounds, saved) {
  if (!saved) return null;
  return backgrounds.find(item => saved.arquivo ? item.arquivo === saved.arquivo : item.url === saved.url) || null;
}
