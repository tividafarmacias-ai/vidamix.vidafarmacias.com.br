import { artworkDraftSource, normalizeArtworkDraft, readArtworkDraft, writeArtworkDraft } from './artwork-draft.js';
import { normalizePriceTagOffer } from './precificador/model.js';

// A document of ordered pages per format. The page being edited always lives in
// the editor's own draft; the other pages are stored here as normalized drafts.
const PREFIX = 'vidamix:artwork-pages:v1:';
export const PAGE_LIMIT = 60;
export const ARTWORK_FORMATS = Object.freeze({
  stories: { name: 'Stories', path: '/artes/stories', perPage: 1, needsImage: true, paged: true },
  feed: { name: 'Feed', path: '/artes/feed', perPage: 1, needsImage: true, paged: true },
  'indoor-h': { name: 'TV Indoor', path: '/artes/indoor-h', perPage: 5, needsImage: true, paged: false },
  a4: { name: 'Panfleto', path: '/artes/a4', perPage: 20, needsImage: true, paged: true },
  precificador: { name: 'Precificador', path: '/artes/precificador', perPage: 6, needsImage: false, paged: true },
});
const isStoryFormat = format => format === 'stories' || format === 'feed';
const clone = value => JSON.parse(JSON.stringify(value));

export function emptyArtworkPage(format, from = null) {
  const base = from ? clone(from) : {};
  if (isStoryFormat(format)) {
    return normalizeArtworkDraft(format, { selectedBackground: base.selectedBackground, backgroundChosen: base.backgroundChosen,
      validityDate: base.validityDate });
  }
  if (format === 'indoor-h') return normalizeArtworkDraft(format, { selection: [], background: base.background, validityDate: base.validityDate });
  return normalizeArtworkDraft(format, { ...base, selection: [] }) || normalizeArtworkDraft(format, { selection: [] });
}

export function pageProductCount(format, page) {
  if (!page) return 0;
  if (isStoryFormat(format)) return [page.selectedProduct, page.compositionMode === 'single' ? null : page.secondaryProduct].filter(Boolean).length;
  return page.selection?.length || 0;
}

export function pageLabel(format, page) {
  if (!page) return 'Página vazia';
  if (isStoryFormat(format)) {
    const names = [page.selectedProduct, page.compositionMode === 'single' ? null : page.secondaryProduct].filter(Boolean).map(item => item.nome);
    return names.length ? names.join(' + ') : 'Página vazia';
  }
  const count = page.selection?.length || 0;
  if (!count) return 'Página vazia';
  const first = page.selection[0].label || page.selection[0].product.nome;
  return count === 1 ? first : `${first} e mais ${count - 1}`;
}

function readDocument(format, storage) {
  try {
    const saved = JSON.parse(storage.getItem(PREFIX + format));
    if (saved?.version !== 1 || !Array.isArray(saved.pages) || !saved.pages.length) return null;
    const pages = saved.pages.slice(0, PAGE_LIMIT).map(page => normalizeArtworkDraft(format, page) || emptyArtworkPage(format));
    const current = Number.isSafeInteger(saved.current) ? Math.min(Math.max(saved.current, 0), pages.length - 1) : 0;
    return { source: typeof saved.source === 'string' ? saved.source : '||', current, pages };
  } catch { return null; }
}

function writeDocument(format, document, storage) {
  try {
    storage.setItem(PREFIX + format, JSON.stringify({ version: 1, source: document.source, current: document.current, pages: document.pages }));
    return true;
  } catch { return false; }
}

// Opening a different catalogue/campaign link starts a new artwork, as the drafts already do.
export function createArtworkPages(format, { search = '', storage = globalThis.localStorage } = {}) {
  if (!ARTWORK_FORMATS[format]?.paged) throw new Error('Este formato não tem páginas.');
  const source = artworkDraftSource(search);
  let document = readDocument(format, storage);
  if (!document || (source !== '||' && document.source !== source)) {
    document = { source, current: 0, pages: [readArtworkDraft(format, storage)?.data || emptyArtworkPage(format)] };
    writeDocument(format, document, storage);
  }
  function capture() {
    const live = readArtworkDraft(format, storage)?.data;
    if (live) document.pages[document.current] = live;
  }
  function open(index) {
    document.current = Math.min(Math.max(index, 0), document.pages.length - 1);
    writeDocument(format, document, storage);
    writeArtworkDraft(format, document.pages[document.current], source, storage);
    return document.pages[document.current];
  }
  return {
    get current() { return document.current; },
    get count() { return document.pages.length; },
    get canAdd() { return document.pages.length < PAGE_LIMIT; },
    pages() { capture(); return document.pages.map(clone); },
    capture,
    go(index) { capture(); return index === document.current ? null : open(index); },
    add({ duplicate = false } = {}) {
      capture();
      if (document.pages.length >= PAGE_LIMIT) return null;
      const current = document.pages[document.current];
      document.pages.splice(document.current + 1, 0, duplicate ? clone(current) : emptyArtworkPage(format, current));
      return open(document.current + 1);
    },
    replaceAll(pages, current = 0) {
      capture();
      if (!Array.isArray(pages) || !pages.length || pages.length > PAGE_LIMIT) return null;
      const normalized = pages.map(page => normalizeArtworkDraft(format, page) || emptyArtworkPage(format));
      const previous = document;
      document = { source, current: Math.min(Math.max(current, 0), normalized.length - 1), pages: normalized };
      if (!writeDocument(format, document, storage)) { document = previous; return null; }
      writeArtworkDraft(format, document.pages[document.current], source, storage);
      return document.pages[document.current];
    },
    remove() {
      capture();
      if (document.pages.length < 2) return null;
      document.pages.splice(document.current, 1);
      return open(Math.min(document.current, document.pages.length - 1));
    },
    move(direction) {
      capture();
      const target = document.current + direction;
      if (![-1, 1].includes(direction) || target < 0 || target >= document.pages.length) return false;
      [document.pages[document.current], document.pages[target]] = [document.pages[target], document.pages[document.current]];
      document.current = target;
      writeDocument(format, document, storage);
      return true;
    },
  };
}

// All pages of a format, in order. Formats without pages expose their single draft.
export function readArtworkDocument(format, storage = globalThis.localStorage) {
  const live = readArtworkDraft(format, storage);
  if (!ARTWORK_FORMATS[format]?.paged) return live ? [live.data] : [];
  const document = readDocument(format, storage);
  if (!document) return live ? [live.data] : [];
  const pages = [...document.pages];
  if (live) pages[document.current] = live.data;
  return pages;
}

// Products in reading order, with the offer data every format understands.
export function artworkItems(format, pages) {
  return pages.flatMap(page => {
    if (!page) return [];
    if (isStoryFormat(format)) {
      const old = value => page.useOriginalPrice ? value : '';
      const items = [];
      if (page.selectedProduct) items.push({ product: page.selectedProduct, price: page.price, originalPrice: old(page.originalPrice) });
      if (page.compositionMode !== 'single' && page.secondaryProduct) {
        items.push(page.compositionMode === 'combo' ? { product: page.secondaryProduct, price: '', originalPrice: '' }
          : { product: page.secondaryProduct, price: page.secondaryPrice, originalPrice: old(page.secondaryOriginalPrice) });
      }
      return items;
    }
    return (page.selection || []).map(entry => ({ ...entry }));
  });
}

function firstValue(pages, key) {
  return pages.find(page => typeof page?.[key] === 'string' && page[key].trim())?.[key] || '';
}

function chunk(items, size) {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
}

// Every product is kept when the target has room for it; extra pages are added instead.
// Limits of the target are reported: missing images, TV Indoor's five products and the page limit.
export function convertArtwork(fromFormat, pages, toFormat) {
  const target = ARTWORK_FORMATS[toFormat];
  if (!ARTWORK_FORMATS[fromFormat] || !target || fromFormat === toFormat) throw new Error('Conversão de formato inválida.');
  const validityDate = firstValue(pages, 'validityDate');
  const all = artworkItems(fromFormat, pages);
  const withImage = target.needsImage ? all.filter(item => item.product?.imagem_local_url) : all;
  const skippedNoImage = all.length - withImage.length;
  let result;
  let overflow = 0;

  if (isStoryFormat(fromFormat) && isStoryFormat(toFormat)) {
    // Same composition per page; each format has its own background library and canvas size.
    result = pages.filter(page => pageProductCount(fromFormat, page)).map(page => ({ ...clone(page),
      selectedBackground: null, backgroundChosen: false, layout: null }));
  } else if (isStoryFormat(toFormat)) {
    result = withImage.map(item => ({ compositionMode: 'single', compositionChosen: true, selectedProduct: item.product,
      price: item.price || '', originalPrice: item.originalPrice || '', useOriginalPrice: Boolean(item.originalPrice), validityDate }));
  } else {
    const seen = new Set();
    let unique = withImage.filter(item => !seen.has(item.product.id) && seen.add(item.product.id));
    if (toFormat === 'indoor-h') {
      overflow = Math.max(0, unique.length - target.perPage);
      unique = unique.slice(0, target.perPage);
    }
    const sameFamily = ['a4', 'precificador'].includes(fromFormat);
    const sourcePage = pages.find(Boolean) || {};
    result = chunk(unique, target.perPage).map(selection => {
      const entries = selection.map(item => ({ product: item.product, price: item.price || '', originalPrice: item.originalPrice || '',
        label: item.label || '', ...(toFormat === 'precificador' ? normalizePriceTagOffer(fromFormat === 'precificador' ? item : {}) : {}),
        ...(toFormat === 'indoor-h' ? { duration: item.duration } : {}) }));
      if (toFormat === 'indoor-h') return { selection: entries, validityDate };
      if (toFormat === 'a4') return { selection: entries, validityDate, title: fromFormat === 'a4' ? sourcePage.title : 'Ofertas da semana',
        footer: sameFamily ? sourcePage.footer : '', layout: 'vitrine' };
      return { selection: entries, validityDate, title: 'OFERTA', footer: sameFamily ? sourcePage.footer : '' };
    });
  }
  if (!result.length) result = [emptyArtworkPage(toFormat)];
  if (result.length > PAGE_LIMIT) {
    overflow += artworkItems(toFormat, result.slice(PAGE_LIMIT).map(page => normalizeArtworkDraft(toFormat, page))).length;
    result = result.slice(0, PAGE_LIMIT);
  }
  const normalized = result.map(page => normalizeArtworkDraft(toFormat, page) || emptyArtworkPage(toFormat));
  return { pages: normalized, products: artworkItems(toFormat, normalized).length, skippedNoImage, overflow };
}

// Replaces the target format's artwork and opens it on its first page.
export function saveConvertedArtwork(toFormat, pages, storage = globalThis.localStorage) {
  if (ARTWORK_FORMATS[toFormat].paged) writeDocument(toFormat, { source: '||', current: 0, pages }, storage);
  return writeArtworkDraft(toFormat, pages[0], '||', storage);
}
