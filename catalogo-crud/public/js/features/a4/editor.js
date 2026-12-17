import { authFetch } from '../../auth-session.js';
import { createArtworkDraftStore } from '../artwork-draft.js';
import { rememberCreatedArtwork } from '../created-artworks.js';
import { bindPriceInput } from '../stories/price-input.js';
import { getBackgroundBadgeTheme } from '../stories/background-theme.js';
import { A4_WIDTH, A4_HEIGHT, PRODUCT_LIMIT as A4_PRODUCT_LIMIT, LAYOUTS, PAGE, CONTENT, getLayoutSlots, addProduct as addA4Product, moveProduct } from './model.js';
import { drawA4Page } from './renderer.js';
import { PRODUCT_LIMIT as PRICE_TAG_LIMIT, DEFAULT_PRICE_TAG_LAYOUT, PRICE_TAG_LAYOUTS, addProduct as addPriceTag,
  getPriceTagPage, getPriceTagLayoutCount, getPriceTagSlots, getPriceTagOfferError } from '../precificador/model.js';
import { createOfferControls } from '../precificador/offer-controls.js';
import { drawPriceTagPage } from '../precificador/renderer.js';
import { createA4PdfPages } from './pdf.js';
import { mountArtworkPager } from '../artwork-pager.js';
import { PAGE_LIMIT } from '../artwork-pages.js';
import { createOfferValidityText } from '../offer-validity.js';
import { withPrintDensity } from './png.js';
import { initA4Sidebar } from './sidebar.js';
import { initPrintPreviewZoom } from './preview-zoom.js';
import { bindStoreFooterPreference, hasStoreInfo } from '../store-footer.js';
import { bindOptionMenu } from '../../share-menu.js';
import { loadCampaignSelection } from '../campanha/selection.js';

const isPriceTag = document.body.dataset.printFormat === 'precificador';
const backgroundSources = isPriceTag ? ['precificador'] : ['feed'];
const format = isPriceTag ? 'precificador' : 'a4';
const PRODUCT_LIMIT = isPriceTag ? PRICE_TAG_LIMIT : A4_PRODUCT_LIMIT;
const addProduct = isPriceTag ? addPriceTag : addA4Product;
const drawPage = isPriceTag ? drawPriceTagPage : drawA4Page;
const nameLabel = isPriceTag ? 'Nome na etiqueta' : 'Nome na página';
const byId = id => document.getElementById(`a4-${id}`);
const ui = Object.fromEntries(['main', 'layouts', 'sheet-layouts', 'title', 'footer', 'validity-date', 'backgrounds', 'background-status', 'background-mode',
  'background-help', 'background-mode-field', 'source-tabs', 'no-background', 'source-feed', 'source-stories', 'source-precificador', 'reload-backgrounds', 'search', 'results', 'results-summary',
  'load-more', 'selected', 'selection-count', 'canvas', 'two-up-button', 'preview-loading', 'retry-preview', 'text-warning', 'share-button', 'share-menu',
  'status', 'pdf', 'png', 'print', 'print-image', 'download-link', 'include-images', 'include-store-info', 'image-warning', 'orientation'].map(id => [id, byId(id)]));
const shareMenu = bindOptionMenu(ui['share-button'], ui['share-menu']);
const draft = createArtworkDraftStore(format, { search: location.search });
const restored = draft.load();
const state = { selection: [], layout: 'vitrine', title: isPriceTag ? 'OFERTA' : 'Ofertas da semana', footer: '', validityDate: '',
  includeImages: false, orientation: isPriceTag ? 'landscape' : 'portrait', sheetLayout: DEFAULT_PRICE_TAG_LAYOUT,
  twoUp: false, background: null, backgroundMode: 'bands', ...restored,
  products: [], page: 0, total: 0, hasMore: false, productRequest: null, productError: false,
  backgrounds: { feed: [], stories: [], precificador: [] }, backgroundLoading: new Set(), backgroundErrors: {},
  source: isPriceTag ? 'precificador' : 'feed', backgroundError: '', initialProductError: '', snapshot: null, version: 0,
  busy: false, downloadUrl: null, printVersion: -1 };
if (isPriceTag) state.includeImages = false;
const images = new Map();
const context = ui.canvas.getContext('2d');
let storeInfo = null;
const sidebar = initA4Sidebar(document, isPriceTag);
const previewZoom = initPrintPreviewZoom();
let previewTimer, searchTimer;
let draftReady = Boolean(restored) || (!new URLSearchParams(location.search).has('productId')
  && !new URLSearchParams(location.search).has('selection'));
let pager = null;
let printUrls = [];
const pageCount = () => pager?.pages?.count || 1;

function syncPageOrientation() {
  if (!isPriceTag) {
    const landscape = state.twoUp === true;
    ui.canvas.width = landscape ? PAGE.height : PAGE.width;
    ui.canvas.height = landscape ? PAGE.width : PAGE.height;
    ui.canvas.style.aspectRatio = `${ui.canvas.width} / ${ui.canvas.height}`;
    document.body.dataset.orientation = landscape ? 'landscape' : 'portrait';
    const label = document.getElementById('a4-orientation-label');
    if (label) label.textContent = landscape ? '2 por folha · Paisagem' : 'Retrato';
    if (ui['two-up-button']) {
      const action = landscape ? 'Voltar para 1 panfleto por folha A4 retrato' : 'Imprimir 2 panfletos em uma folha A4 paisagem';
      ui['two-up-button'].setAttribute('aria-pressed', String(landscape));
      ui['two-up-button'].setAttribute('aria-label', action);
      ui['two-up-button'].title = action;
    }
    previewZoom.resize?.();
    return;
  }
  state.orientation = 'landscape';
  const page = getPriceTagPage();
  ui.canvas.width = page.width; ui.canvas.height = page.height;
  ui.canvas.style.aspectRatio = `${page.width} / ${page.height}`;
  document.body.dataset.orientation = 'landscape';
  document.body.dataset.sheetLayout = state.sheetLayout;
  const layout = PRICE_TAG_LAYOUTS.find(item => item.id === state.sheetLayout) || PRICE_TAG_LAYOUTS.at(-1);
  const guide = state.sheetLayout === 'one' ? 'A arte A4 inteira corresponde a um precificador.'
    : state.sheetLayout === 'three' ? 'A arte da faixa é repetida em três unidades horizontais.'
      : 'A arte da etiqueta é repetida em duas colunas e três linhas.';
  byId('label-size').textContent = `${layout.count} por folha · ${guide} Imprima em escala de 100%.`;
  byId('page-size').textContent = 'A4 paisagem · 297 × 210 mm · 300 dpi';
  previewZoom.resize?.();
}

function element(tag, className = '', text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function button(text, action, className = '') {
  const node = element('button', className, text);
  node.type = 'button'; node.addEventListener('click', action); return node;
}
function thumbnail(url) {
  const image = element('img'); image.alt = ''; image.loading = 'lazy'; image.decoding = 'async'; image.src = url; return image;
}
function selectionLimit() { return isPriceTag ? getPriceTagLayoutCount(state.sheetLayout) : PRODUCT_LIMIT; }
function getBackgroundAsset(theme, sheetLayout = state.sheetLayout) {
  return isPriceTag ? theme?.layouts?.[sheetLayout] || null : theme;
}
function status(message, error = false) { ui.status.textContent = message; ui.status.hidden = !message; ui.status.classList.toggle('is-error', error); }
function saveDraft() { return draftReady && draft.save(state); }
function setPreviewLoading(loading, { stale = false } = {}) {
  ui['preview-loading'].hidden = !loading;
  const previewStage = ui['preview-loading'].parentElement;
  previewStage?.classList.toggle('is-preview-stale', Boolean(loading && stale));
  previewStage?.setAttribute('aria-busy', String(loading && !stale));
}
function clearDownload() {
  if (state.downloadUrl) URL.revokeObjectURL(state.downloadUrl);
  state.downloadUrl = null; ui['download-link'].hidden = true; ui['download-link'].removeAttribute('href');
}

function syncControls() {
  const count = state.selection.length;
  const limit = selectionLimit();
  ui['selection-count'].textContent = `${count} / ${limit}`;
  ui.pdf.disabled = ui.png.disabled = ui.print.disabled = state.busy || !state.snapshot || !count;
  ui['share-button'].disabled = state.busy || !state.snapshot || !count;
  if (ui['share-button'].disabled) shareMenu.close();
  const pages = pageCount();
  ui.pdf.textContent = state.busy ? 'Preparando…' : pages > 1 ? `Baixar PDF · ${pages} páginas` : 'Baixar PDF';
  ui.print.textContent = pages > 1 ? `Imprimir ${pages} páginas` : 'Imprimir';
  ui.png.textContent = pages > 1 ? 'Baixar PNG desta página' : 'Baixar imagem PNG';
  ui.main.setAttribute('aria-busy', String(state.busy));
  for (const node of ui.main.querySelectorAll('input, textarea, select, button')) node.disabled = state.busy;
  if (ui['include-store-info']) ui['include-store-info'].disabled = state.busy || !hasStoreInfo(storeInfo);
  ui['background-mode'].disabled = state.busy || !state.background;
  ui['load-more'].disabled = state.busy || Boolean(state.productRequest);
  ui['reload-backgrounds'].disabled = state.busy || state.backgroundLoading.has(state.source);
  for (const node of ui.results.querySelectorAll('button')) {
    const selected = node.getAttribute('aria-pressed') === 'true';
    const product = state.products.find(item => String(item.id) === node.dataset.productId);
    node.disabled = state.busy || (!isPriceTag && !product?.imagem_local_url) || (!selected && count >= limit);
  }
  for (const [index, row] of [...ui.selected.children].entries()) {
    for (const node of row.querySelectorAll('[data-move]')) {
      node.disabled = state.busy || (node.dataset.move === '-1' ? index === 0 : index === count - 1);
    }
  }
  previewZoom.syncControls(state.busy);
  // The page bar sits inside the editor; it resolves its own disabled states after the loop above.
  pager?.sync();
}

function invalidatePreview() {
  clearTimeout(previewTimer);
  state.version += 1; state.snapshot = null; state.printVersion = -1;
  ui['print-image'].removeAttribute('src');
  saveDraft(); clearDownload();
  ui['retry-preview'].hidden = true;
  ui['text-warning'].hidden = true;
  if (ui['image-warning']) ui['image-warning'].hidden = true;
  setPreviewLoading(true);
  status('');
  syncControls();
  previewTimer = setTimeout(() => void preparePreview(), 120);
}

function loadImage(url) {
  if (images.has(url)) return images.get(url);
  const promise = new Promise((resolve, reject) => {
    const image = new Image(); image.decoding = 'async';
    const timeout = setTimeout(() => finish(new Error('Uma imagem demorou demais para carregar. Tente novamente.')), 20000);
    function finish(error) {
      clearTimeout(timeout); image.onload = image.onerror = null;
      if (error) reject(error); else resolve(image);
    }
    image.onload = () => finish(image.naturalWidth && image.naturalHeight ? null : new Error('Uma imagem está vazia.'));
    image.onerror = () => finish(new Error('Não foi possível carregar uma imagem. Tente novamente ou remova o produto/fundo indisponível.'));
    image.src = url;
  });
  images.set(url, promise);
  promise.catch(() => { if (images.get(url) === promise) images.delete(url); });
  return promise;
}

const fontsReady = Promise.all([400, 500, 600, 700, 800].map(weight => document.fonts.load(`${weight} 20px Poppins`)));
async function preparePreview() {
  const version = state.version;
  try {
    if (!context) throw new Error('Não foi possível abrir a prévia neste navegador.');
    const invalidOffer = isPriceTag && state.selection.find(entry => getPriceTagOfferError(entry));
    if (invalidOffer) {
      state.snapshot = null;
      setPreviewLoading(true, { stale: true });
      ui['retry-preview'].hidden = true;
      status(`${invalidOffer.product.nome}: ${getPriceTagOfferError(invalidOffer)}`, true);
      return;
    }
    if (state.backgroundError) throw new Error(state.backgroundError);
    if (state.background && state.backgroundLoading.has(state.background.source)) return;
    const selection = state.selection.map(entry => ({ ...entry, product: { ...entry.product } }));
    const includeImages = !isPriceTag;
    const imageUrls = includeImages ? selection.map(entry => entry.product.imagem_local_url) : [];
    const backgroundAsset = getBackgroundAsset(state.background);
    const needed = new Set([backgroundAsset?.url, ...imageUrls]);
    for (const url of images.keys()) if (!needed.has(url)) images.delete(url);
    const [backgroundImage, productImages] = await Promise.all([
      backgroundAsset ? loadImage(backgroundAsset.url) : null,
      Promise.all(imageUrls.map(url => url ? loadImage(url) : null)), fontsReady,
    ]);
    if (version !== state.version) return;
    const validityText = createOfferValidityText(state.validityDate);
    const footer = isPriceTag ? state.footer.trim()
      : [state.footer.trim(), validityText].filter(Boolean).join(' · ');
    const snapshot = { selection, productImages, backgroundImage, theme: backgroundImage && !isPriceTag ? getBackgroundBadgeTheme(backgroundImage) : undefined,
      layout: state.layout, sheetLayout: state.sheetLayout, title: state.title, footer, validityText, backgroundMode: state.backgroundMode,
      includeImages, orientation: isPriceTag ? 'landscape' : state.orientation, twoUp: state.twoUp === true,
      storeInfo: ui['include-store-info']?.checked ? storeInfo : null };
    const { warnings } = drawSnapshot(context, { ...snapshot, placeholders: !selection.length });
    state.snapshot = selection.length ? snapshot : null;
    setPreviewLoading(false);
    ui['text-warning'].hidden = !isPriceTag || !warnings.length;
    ui['text-warning'].textContent = isPriceTag && warnings.length
      ? `Há texto abreviado em ${warnings.length} etiqueta(s). Ajuste o “Nome na etiqueta” ou o rodapé antes de imprimir.`
      : '';
    if (ui['image-warning']) {
      const missing = includeImages && selection.filter(entry => !entry.product.imagem_local_url).length;
      ui['image-warning'].hidden = !missing;
      ui['image-warning'].textContent = missing ? `${missing} produto(s) sem imagem no catálogo. Essas etiquetas serão impressas somente com texto.` : '';
    }
    status(state.initialProductError, Boolean(state.initialProductError));
  } catch (error) {
    if (version !== state.version) return;
    state.snapshot = null; setPreviewLoading(true, { stale: true });
    status(error.message, true); ui['retry-preview'].hidden = false;
  } finally { if (version === state.version) syncControls(); }
}

function renderLayouts() {
  if (isPriceTag) {
    ui['sheet-layouts'].replaceChildren();
    for (const layout of PRICE_TAG_LAYOUTS) {
      const choice = button('', () => {
        if (state.busy || !draftReady) return;
        const pageStore = pager?.pages;
        if (!pageStore) {
          status('Não foi possível reorganizar as páginas deste Precificador.', true);
          return;
        }
        if (!saveDraft()) {
          status('Não foi possível salvar a página atual. Os produtos não foram reorganizados.', true);
          return;
        }
        const existing = pageStore.pages();
        const current = pageStore.current;
        const precedingProducts = existing.slice(0, current).reduce((total, page) => total + (page.selection?.length || 0), 0);
        const products = existing.flatMap(page => page.selection || []);
        const chunks = Array.from({ length: Math.max(1, Math.ceil(products.length / layout.count)) }, (_, index) =>
          products.slice(index * layout.count, (index + 1) * layout.count));
        if (chunks.length > PAGE_LIMIT) {
          status(`O limite de ${PAGE_LIMIT} páginas seria ultrapassado. Os produtos foram mantidos nas páginas atuais.`, true);
          return;
        }
        const template = existing[current] || {};
        const nextPages = chunks.map(selection => ({ ...template, selection, sheetLayout: layout.id }));
        const nextCurrent = Math.min(nextPages.length - 1, Math.floor(precedingProducts / layout.count));
        const page = pageStore.replaceAll(nextPages, nextCurrent);
        if (!page) {
          status('Não foi possível salvar a reorganização. Os produtos foram mantidos nas páginas atuais.', true);
          return;
        }
        applyPage(page);
        pager.sync();
        status(products.length
          ? `${products.length} produtos distribuídos em ${nextPages.length} ${nextPages.length === 1 ? 'página' : 'páginas'}, com ${layout.count} ${layout.count === 1 ? 'etiqueta' : 'etiquetas'} por folha.`
          : 'Layout atualizado.');
      }, 'precificador-layout-choice');
      choice.setAttribute('aria-label', `${layout.count} precificador(es) por folha A4 paisagem. ${layout.description}`);
      choice.setAttribute('aria-pressed', String(state.sheetLayout === layout.id));
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 1485 1050'); svg.setAttribute('aria-hidden', 'true');
      const sheet = document.createElementNS(svg.namespaceURI, 'rect');
      Object.entries({ x: 8, y: 8, width: 1469, height: 1034, rx: 28 }).forEach(([key, value]) => sheet.setAttribute(key, value));
      sheet.setAttribute('class', 'precificador-layout-sheet'); svg.append(sheet);
      const slots = layout.id === 'one' ? [{ x: 22, y: 22, width: 1441, height: 1018 }] : getPriceTagSlots(layout.count, layout.id);
      for (const slot of slots) {
        const rect = document.createElementNS(svg.namespaceURI, 'rect');
        for (const key of ['x', 'y', 'width', 'height']) rect.setAttribute(key, slot[key]);
        rect.setAttribute('class', 'precificador-layout-slot'); svg.append(rect);
      }
      choice.append(svg, element('strong', '', `${layout.count} por folha`), element('span', '', layout.description));
      ui['sheet-layouts'].append(choice);
    }
    return;
  }
  for (const layout of LAYOUTS) {
    const choice = button('', () => {
      if (state.busy) return;
      state.layout = layout.id;
      for (const node of ui.layouts.children) node.setAttribute('aria-pressed', String(node.dataset.layout === state.layout));
      invalidatePreview();
    }, 'a4-layout');
    choice.dataset.layout = layout.id; choice.title = layout.description;
    choice.setAttribute('aria-label', `${layout.name}. ${layout.description}`);
    choice.setAttribute('aria-pressed', String(state.layout === layout.id));
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${PAGE.width} ${PAGE.height}`); svg.setAttribute('aria-hidden', 'true');
    for (const slot of [{ x: 0, y: 0, width: PAGE.width, height: PAGE.height, paper: true },
      { x: CONTENT.x, y: 70, width: CONTENT.width, height: 200, featured: true }, ...getLayoutSlots(layout.id, 8)]) {
      const rect = document.createElementNS(svg.namespaceURI, 'rect');
      for (const key of ['x', 'y', 'width', 'height']) rect.setAttribute(key, slot[key]);
      rect.setAttribute('rx', slot.paper ? '45' : '18');
      rect.setAttribute('fill', slot.paper ? '#fff' : 'currentColor');
      if (!slot.paper) rect.setAttribute('opacity', slot.featured ? '.9' : '.35');
      svg.append(rect);
    }
    choice.append(svg, element('span', '', layout.name)); ui.layouts.append(choice);
  }
}

function updateSelection(next, focusId, direction) {
  if (state.busy || next === state.selection) return;
  if (isPriceTag && next.length > selectionLimit()) return;
  state.selection = next;
  state.initialProductError = '';
  renderSelected(); renderResults(); invalidatePreview();
  if (focusId) {
    const row = ui.selected.querySelector(`[data-product-id="${focusId}"]`);
    const action = row?.querySelector(`[data-move="${direction}"]:not(:disabled)`) || row?.querySelector('button:not(:disabled)');
    (action || byId('selected-heading')).focus({ preventScroll: true });
  }
}

function renderSelected() {
  ui.selected.replaceChildren();
  if (!state.selection.length) ui.selected.append(element('li', 'a4-empty', ui.main.hasAttribute('data-a4-retractable-sidebar')
    ? 'Abra a seleção de produtos para adicionar itens à página.' : 'Sua seleção aparece aqui. Encontre um produto no catálogo acima.'));
  state.selection.forEach((entry, index) => {
    const { product } = entry;
    const row = element('li'); row.dataset.productId = product.id;
    const heading = element('div', 'a4-selected-product');
    if (product.imagem_local_url) heading.append(thumbnail(product.imagem_local_url));
    heading.append(element('strong', '', `${index + 1}. ${product.nome}`));
    const actions = element('div', 'a4-item-actions');
    if (!isPriceTag) {
      for (const [direction, label] of [[-1, '↑'], [1, '↓']]) {
        const control = button(label, () => updateSelection(moveProduct(state.selection, product.id, direction), product.id, direction));
        control.dataset.move = direction; control.setAttribute('aria-label', `${direction < 0 ? 'Subir' : 'Descer'} ${product.nome}`); actions.append(control);
      }
    }
    const remove = button('Remover', () => updateSelection(state.selection.filter(item => item.product.id !== product.id),
      state.selection[index + 1]?.product.id || state.selection[index - 1]?.product.id || product.id));
    remove.setAttribute('aria-label', `Remover ${product.nome}`); actions.append(remove);
    const prices = element('div', 'a4-prices');
    let offerControls;
    for (const [field, label] of [['originalPrice', 'De (R$)'], ['price', 'Por (R$)']]) {
      const host = element('label', 'a4-price', label), input = element('input');
      input.type = 'text'; input.inputMode = 'numeric'; input.maxLength = 16; input.placeholder = '0,00';
      input.value = entry[field]; input.dataset.priceField = field; input.setAttribute('aria-label', `${label} de ${product.nome}`);
      bindPriceInput(input, value => { if (!state.busy && value !== entry[field]) { entry[field] = value; offerControls?.refresh(); invalidatePreview(); } });
      host.append(input); prices.append(host);
    }
    const name = element('label', 'a4-field', nameLabel);
    const input = element('input'); input.type = 'text'; input.maxLength = 120;
    input.value = entry.label || ''; input.placeholder = product.nome; input.setAttribute('aria-label', `${nameLabel} de ${product.nome}`);
    input.addEventListener('input', () => { entry.label = input.value; invalidatePreview(); }); name.append(input);
    row.append(heading);
    row.append(actions);
    if (isPriceTag) {
      offerControls = createOfferControls(entry, prices, invalidatePreview);
      row.append(offerControls.node);
    }
    row.append(prices, name); ui.selected.append(row);
  });
  syncControls();
}

function renderResults() {
  ui.results.replaceChildren();
  for (const product of state.products) {
    const selected = state.selection.some(item => item.product.id === product.id);
    const choice = button('', () => {
      updateSelection(selected ? state.selection.filter(item => item.product.id !== product.id) : addProduct(state.selection, product));
      ui.results.querySelector(`[data-product-id="${product.id}"]`)?.focus({ preventScroll: true });
    }, 'a4-product');
    choice.dataset.productId = product.id; choice.setAttribute('aria-pressed', String(selected));
    choice.setAttribute('aria-label', `${selected ? 'Remover' : 'Adicionar'} ${product.nome}`);
    choice.append(product.imagem_local_url ? thumbnail(product.imagem_local_url) : element('span', '', '—'),
      element('strong', '', product.nome), element('span', '', selected ? '✓' : '+'));
    ui.results.append(choice);
  }
  if (!state.products.length) ui.results.append(element('p', 'a4-empty', state.productRequest ? 'Buscando produtos…'
    : state.productError ? 'Não foi possível carregar o catálogo.' : isPriceTag ? 'Nenhum produto encontrado.' : 'Nenhum produto com imagem encontrado.'));
  ui['results-summary'].textContent = `${state.products.length} de ${state.total} produtos${isPriceTag ? '' : ' com imagem'}`;
  ui['load-more'].hidden = !state.hasMore && !state.productError;
  ui['load-more'].textContent = state.productError ? 'Tentar carregar produtos novamente' : 'Carregar mais produtos';
  ui.results.setAttribute('aria-busy', String(Boolean(state.productRequest))); syncControls();
}

async function fetchJson(url, signal = AbortSignal.timeout(20000)) {
  const response = await authFetch(url, { signal });
  if (!response.ok) throw new Error(response.status === 401 ? 'Sua sessão expirou. Entre novamente.' : 'Não foi possível carregar os dados. Tente novamente.');
  return response.json();
}
async function loadStoreProfile() {
  try { storeInfo = (await fetchJson('/api/account/store')).store; }
  catch { storeInfo = null; }
  syncControls();
  if (storeFooterPreference.restore()) invalidatePreview();
}
async function loadProducts(append = false) {
  state.productRequest?.abort();
  const controller = new AbortController(); state.productRequest = controller; state.productError = false;
  if (!append) { state.products = []; state.page = 0; state.total = 0; state.hasMore = false; }
  renderResults();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const params = new URLSearchParams({ q: ui.search.value.trim(), status: 'ativo', pageSize: '24', page: String(state.page + 1) });
    if (!isPriceTag) params.set('imagem', 'com');
    const data = await fetchJson(`/api/products?${params}`, controller.signal);
    if (state.productRequest !== controller) return;
    state.products = append ? [...state.products, ...data.items] : data.items;
    state.page = data.pagination.page; state.total = data.pagination.total; state.hasMore = state.page < data.pagination.totalPages;
  } catch (error) {
    if (state.productRequest !== controller) return;
    state.productError = true; status(error.name === 'AbortError' ? 'A busca demorou demais. Tente novamente.' : error.message, true);
  } finally {
    clearTimeout(timeout);
    if (state.productRequest === controller) { state.productRequest = null; renderResults(); }
  }
}

function renderBackgrounds() {
  ui.backgrounds.replaceChildren();
  for (const source of ['feed', 'stories', 'precificador']) {
    const tab = ui[`source-${source}`];
    if (!tab) continue;
    tab.hidden = !backgroundSources.includes(source);
    tab.setAttribute('aria-pressed', String(state.source === source));
  }
  if (ui['source-tabs']) ui['source-tabs'].hidden = backgroundSources.length < 2;
  ui['no-background'].setAttribute('aria-pressed', String(!state.background));
  for (const background of state.backgrounds[state.source]) {
    const choice = button('', () => {
      state.background = background; state.backgroundError = ''; renderBackgrounds(); invalidatePreview();
      sidebar.close('background');
    }, 'a4-background');
    choice.setAttribute('aria-pressed', String(isPriceTag ? state.background?.id === background.id : state.background?.url === background.url));
    const sourceName = background.source === 'precificador' ? 'Precificador' : background.source === 'feed' ? 'Feed' : 'Stories';
    choice.setAttribute('aria-label', `Usar ${background.source === 'precificador' ? 'tema' : 'fundo'} ${background.nome} de ${sourceName}`);
    if (isPriceTag) {
      const previews = element('span', 'a4-theme-layouts');
      for (const layout of PRICE_TAG_LAYOUTS) {
        const asset = background.layouts?.[layout.id];
        const preview = element('span', `a4-theme-layout${state.sheetLayout === layout.id ? ' is-current' : ''}`);
        if (asset) preview.append(thumbnail(asset.thumbnail_url || asset.url));
        preview.append(element('small', '', String(layout.count)));
        previews.append(preview);
      }
      choice.append(previews, element('span', 'a4-background-name', background.nome));
    } else choice.append(thumbnail(background.thumbnail_url || background.url), element('span', '', background.nome));
    ui.backgrounds.append(choice);
  }
  const loading = state.backgroundLoading.has(state.source), error = state.backgroundErrors[state.source];
  ui.backgrounds.setAttribute('aria-busy', String(loading));
  ui['background-status'].textContent = loading ? `Carregando ${isPriceTag ? 'temas' : 'fundos'}…` : error || (!state.backgrounds[state.source].length
    ? `Nenhum ${isPriceTag ? 'tema' : 'fundo'} disponível neste formato.`
    : state.background ? `Em uso: ${state.background.nome} · ${state.background.source === 'precificador' ? 'Precificador' : state.background.source === 'feed' ? 'Feed' : 'Stories'}`
      : isPriceTag ? 'Escolha um tema próprio ou use o visual econômico.' : 'Escolha um fundo ou use o visual econômico.');
  ui['background-status'].classList.toggle('is-error', Boolean(error));
  ui['reload-backgrounds'].hidden = !error; syncControls();
}
if (isPriceTag) byId('library-title').textContent = 'Temas próprios do Precificador';

async function loadBackgrounds(source) {
  if (!backgroundSources.includes(source)) return;
  if (state.backgroundLoading.has(source)) return;
  state.backgroundLoading.add(source); state.backgroundErrors[source] = ''; renderBackgrounds();
  try {
    const endpoint = source === 'precificador' ? '/api/precificador-backgrounds'
      : source === 'feed' ? '/api/feed-backgrounds' : '/api/story-backgrounds';
    const data = await fetchJson(endpoint);
    state.backgrounds[source] = data.items.map(item => ({ ...item, source }));
    if (state.background?.source === source) {
      const current = state.backgrounds[source].find(item => isPriceTag ? item.id === state.background.id : item.arquivo === state.background.arquivo);
      state.backgroundError = current ? '' : `${isPriceTag ? 'O tema' : 'O fundo'} salvo não está mais disponível. Escolha outro ${isPriceTag ? 'tema' : 'fundo'} ou o visual econômico.`;
      if (current) state.background = current;
    }
  } catch {
    state.backgroundErrors[source] = `Não foi possível carregar ${isPriceTag ? 'os temas' : 'os fundos'} deste formato.`;
    if (state.background?.source === source) state.backgroundError = `Não foi possível recuperar ${isPriceTag ? 'o tema' : 'o fundo'} salvo. Atualize a lista para continuar.`;
  } finally {
    state.backgroundLoading.delete(source); renderBackgrounds();
    if (state.background?.source === source) invalidatePreview();
  }
}

function exportCanvas(snapshot) {
  const canvas = document.createElement('canvas');
  const landscape = isPriceTag || snapshot.twoUp === true;
  canvas.width = landscape ? A4_HEIGHT : A4_WIDTH; canvas.height = landscape ? A4_WIDTH : A4_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não há memória suficiente para exportar. Feche outras abas e tente novamente.');
  drawSnapshot(ctx, snapshot); return canvas;
}

function drawSnapshot(ctx, snapshot) {
  if (isPriceTag || snapshot.twoUp !== true) return drawPage(ctx, snapshot);
  const flyer = document.createElement('canvas');
  flyer.width = Math.ceil(ctx.canvas.width / 2);
  flyer.height = ctx.canvas.height;
  const flyerContext = flyer.getContext('2d');
  if (!flyerContext) throw new Error('Não há memória suficiente para montar os dois panfletos.');
  const result = drawPage(flyerContext, snapshot);
  const halfWidth = ctx.canvas.width / 2;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.drawImage(flyer, 0, 0, flyer.width, flyer.height, 0, 0, halfWidth, ctx.canvas.height);
  ctx.drawImage(flyer, 0, 0, flyer.width, flyer.height, halfWidth, 0, halfWidth, ctx.canvas.height);
  ctx.restore();
  flyer.width = 0; flyer.height = 0;
  return result;
}

function pageOrientation(snapshot) {
  return isPriceTag ? 'landscape' : snapshot.twoUp === true ? 'landscape' : 'portrait';
}
const canvasBlob = (canvas, type) => new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob)
  : reject(new Error('Não foi possível gerar o arquivo. Tente novamente.')), type, .98));

// Other pages of the document are drawn only to export or print all of them; empty pages are skipped.
async function documentSnapshots() {
  if (pageCount() < 2) return [state.snapshot];
  const all = pager.pages.pages();
  const snapshots = [];
  for (const [index, page] of all.entries()) {
    if (index === pager.pages.current) { snapshots.push(state.snapshot); continue; }
    if (!page.selection.length) continue;
    const invalid = isPriceTag && page.selection.find(entry => getPriceTagOfferError(entry));
    if (invalid) throw new Error(`Página ${index + 1} · ${invalid.product.nome}: ${getPriceTagOfferError(invalid)}`);
    const includeImages = !isPriceTag;
    const background = page.background && (state.backgrounds[page.background.source]?.find(item => isPriceTag ? item.id === page.background.id : item.arquivo === page.background.arquivo) || page.background);
    const backgroundAsset = getBackgroundAsset(background, page.sheetLayout);
    const [backgroundImage, productImages] = await Promise.all([backgroundAsset ? loadImage(backgroundAsset.url) : null,
      includeImages ? Promise.all(page.selection.map(entry => entry.product.imagem_local_url ? loadImage(entry.product.imagem_local_url) : null)) : [], fontsReady]);
    const validityText = createOfferValidityText(page.validityDate);
    snapshots.push({ selection: page.selection, productImages, backgroundImage, theme: backgroundImage && !isPriceTag ? getBackgroundBadgeTheme(backgroundImage) : undefined,
      layout: page.layout, sheetLayout: page.sheetLayout, title: page.title, footer: isPriceTag ? page.footer.trim() : [page.footer.trim(), validityText].filter(Boolean).join(' · '),
      validityText, backgroundMode: page.backgroundMode, includeImages, orientation: isPriceTag ? 'landscape' : page.orientation, twoUp: page.twoUp === true,
      storeInfo: ui['include-store-info']?.checked ? storeInfo : null });
  }
  return snapshots;
}
function clearPrintPages() {
  for (const url of printUrls) URL.revokeObjectURL(url);
  printUrls = [];
  const sheet = ui['print-image'].parentElement;
  ui['print-image'].removeAttribute('data-orientation');
  sheet.querySelectorAll('[data-extra-page]').forEach(node => node.remove());
  sheet.classList.remove('is-multipage');
}

// Shows another page of the document in place, without reloading the editor.
function applyPage(page) {
  Object.assign(state, { selection: [], layout: 'vitrine', title: isPriceTag ? 'OFERTA' : 'Ofertas da semana', footer: '', validityDate: '',
    includeImages: false, orientation: isPriceTag ? 'landscape' : 'portrait', sheetLayout: DEFAULT_PRICE_TAG_LAYOUT,
    twoUp: false, background: null, backgroundMode: 'bands' }, page);
  if (isPriceTag) { state.orientation = 'landscape'; state.includeImages = false; }
  state.initialProductError = ''; state.backgroundError = '';
  if (state.background) {
    const loaded = state.backgrounds[state.background.source] || [];
    const current = loaded.find(item => isPriceTag ? item.id === state.background.id : item.arquivo === state.background.arquivo);
    if (current) state.background = current;
    else if (loaded.length && !state.backgroundLoading.has(state.background.source)) {
      state.backgroundError = `${isPriceTag ? 'O tema' : 'O fundo'} desta página não está mais disponível. Escolha outro ${isPriceTag ? 'tema' : 'fundo'} ou o visual econômico.`;
    }
  }
  ui.title.value = state.title; ui.footer.value = state.footer; ui['validity-date'].value = state.validityDate || '';
  ui['background-mode'].value = state.backgroundMode;
  if (ui.orientation) ui.orientation.value = state.orientation;
  syncPageOrientation();
  if (isPriceTag) renderLayouts();
  if (ui['include-images']) ui['include-images'].checked = state.includeImages;
  if (ui.layouts) for (const node of ui.layouts.children) node.setAttribute('aria-pressed', String(node.dataset.layout === state.layout));
  clearPrintPages();
  renderSelected(); renderResults(); renderBackgrounds(); invalidatePreview();
}

async function exportPage(type) {
  if (state.busy || !state.snapshot) return;
  const snapshot = state.snapshot, version = state.version;
  const title = snapshot.title.trim() || (isPriceTag ? 'Precificadores' : 'Panfleto');
  const filename = `${isPriceTag ? format : 'panfleto'}-${title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 70) || 'ofertas'}.${type === 'pdf' ? 'pdf' : 'png'}`;
  state.busy = true; syncControls(); status(type === 'print' ? 'Preparando a impressão…' : 'Gerando arquivo em alta resolução…');
  let canvas;
  try {
    // Let the busy state paint before allocating the full 300 dpi page.
    await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
    const snapshots = type === 'png' ? [snapshot] : await documentSnapshots();
    if (type === 'print') {
      clearPrintPages();
      for (const [index, item] of snapshots.entries()) {
        if (snapshots.length > 1) status(`Preparando a impressão… página ${index + 1} de ${snapshots.length}`);
        canvas = exportCanvas(item);
        const orientation = pageOrientation(item);
        if (index === 0) {
          ui['print-image'].dataset.orientation = orientation;
          ui['print-image'].src = canvas.toDataURL('image/png');
          await ui['print-image'].decode();
        } else {
          const url = URL.createObjectURL(await canvasBlob(canvas, 'image/jpeg'));
          const image = element('img'); image.alt = ''; image.dataset.extraPage = String(index + 1); image.dataset.orientation = orientation; image.src = url;
          printUrls.push(url); ui['print-image'].parentElement.append(image); await image.decode();
          ui['print-image'].parentElement.classList.add('is-multipage');
        }
        canvas.width = 0; canvas.height = 0; canvas = null;
      }
      state.printVersion = version;
      window.print(); status(`Impressão preparada${snapshots.length > 1 ? ` com ${snapshots.length} páginas` : ''}. Use papel A4 e escala de 100%.`);
      return;
    }
    let blob;
    if (type === 'pdf') {
      const pages = [];
      for (const [index, item] of snapshots.entries()) {
        if (snapshots.length > 1) status(`Gerando o PDF… página ${index + 1} de ${snapshots.length}`);
        canvas = exportCanvas(item);
        pages.push({ jpeg: new Uint8Array(await (await canvasBlob(canvas, 'image/jpeg')).arrayBuffer()),
          width: canvas.width, height: canvas.height, orientation: pageOrientation(item) });
        canvas.width = 0; canvas.height = 0; canvas = null;
      }
      blob = createA4PdfPages(pages, snapshot.orientation);
    } else {
      canvas = exportCanvas(snapshot);
      blob = await withPrintDensity(await canvasBlob(canvas, 'image/png'));
    }
    clearDownload(); state.downloadUrl = URL.createObjectURL(blob);
    ui['download-link'].href = state.downloadUrl; ui['download-link'].download = filename; ui['download-link'].hidden = false;
    ui['download-link'].textContent = `Baixar ${type.toUpperCase()} novamente`;
    ui['download-link'].click(); status('Arquivo pronto. Salvando em Artes criadas…');
    const message = await rememberCreatedArtwork({ blob, filename, title, format });
    status(`Arquivo ${type.toUpperCase()} pronto. ${message}`);
  } catch (error) { status(error.message || 'Não foi possível exportar a página. Tente novamente.', true); }
  finally { if (canvas) { canvas.width = 0; canvas.height = 0; } state.busy = false; syncControls(); }
}

ui.title.value = state.title; ui.footer.value = state.footer; ui['validity-date'].value = state.validityDate || ''; ui['background-mode'].value = state.backgroundMode;
if (ui['background-mode-field']) ui['background-mode-field'].hidden = isPriceTag;
ui['no-background'].textContent = isPriceTag ? 'Sem tema · Visual econômico' : 'Sem fundo · Visual econômico';
ui['reload-backgrounds'].textContent = isPriceTag ? 'Tentar carregar temas novamente' : 'Tentar carregar fundos novamente';
if (ui['background-help']) ui['background-help'].textContent = isPriceTag
  ? 'Escolha um tema próprio de Precificador. A arte inteira é mantida na proporção original em cada etiqueta; temas de Feed e Stories não são usados aqui.'
  : 'O cabeçalho do fundo de Feed aparece em cada etiqueta, sem esticar a arte. O centro fica claro para destacar o preço.';
if (ui.orientation) {
  ui.orientation.value = state.orientation;
  ui.orientation.addEventListener('change', () => {
    state.orientation = ui.orientation.value === 'portrait' ? 'portrait' : 'landscape';
    syncPageOrientation(); invalidatePreview();
  });
  syncPageOrientation();
}
if (isPriceTag) syncPageOrientation();
if (ui['two-up-button']) {
  ui['two-up-button'].addEventListener('click', () => {
    if (state.busy) return;
    state.twoUp = !state.twoUp;
    syncPageOrientation();
    invalidatePreview();
  });
  syncPageOrientation();
}
if (ui['include-images']) {
  ui['include-images'].checked = state.includeImages;
  ui['include-images'].addEventListener('change', () => { state.includeImages = ui['include-images'].checked; invalidatePreview(); });
}
const storeFooterPreference = bindStoreFooterPreference(ui['include-store-info'], format);
ui['include-store-info']?.addEventListener('change', invalidatePreview);
for (const [node, field] of [[ui.title, 'title'], [ui.footer, 'footer'], [ui['background-mode'], 'backgroundMode']]) {
  node.addEventListener('input', () => { state[field] = node.value; invalidatePreview(); });
}
ui['validity-date'].addEventListener('input', () => { state.validityDate = ui['validity-date'].value; invalidatePreview(); });
ui.search.addEventListener('input', () => {
  clearTimeout(searchTimer); state.productRequest?.abort(); searchTimer = setTimeout(() => void loadProducts(), 250);
});
ui['load-more'].addEventListener('click', () => void loadProducts(state.page > 0));
for (const source of backgroundSources) ui[`source-${source}`]?.addEventListener('click', () => { state.source = source; renderBackgrounds(); });
ui['no-background'].addEventListener('click', () => { state.background = null; state.backgroundError = ''; renderBackgrounds(); invalidatePreview(); sidebar.close('background'); });
ui['reload-backgrounds'].addEventListener('click', () => void loadBackgrounds(state.source));
ui['retry-preview'].addEventListener('click', () => { images.clear(); invalidatePreview(); });
ui.pdf.addEventListener('click', () => void exportPage('pdf'));
ui.png.addEventListener('click', () => void exportPage('png'));
ui.print.addEventListener('click', () => void exportPage('print'));
window.addEventListener('beforeprint', () => {
  if (!state.snapshot || state.printVersion === state.version) return;
  const canvas = exportCanvas(state.snapshot);
  ui['print-image'].dataset.orientation = pageOrientation(state.snapshot);
  ui['print-image'].src = canvas.toDataURL('image/png'); state.printVersion = state.version;
  canvas.width = 0; canvas.height = 0;
});
window.addEventListener('pagehide', saveDraft);

pager = mountArtworkPager({ format, mount: document.querySelector('.a4-paper-stage')?.parentElement, after: document.querySelector('.a4-paper-stage'),
  flush: saveDraft, apply: applyPage, isBusy: () => state.busy || !draftReady });
renderLayouts(); renderSelected(); renderResults(); invalidatePreview();
void loadProducts(); if (!isPriceTag) void loadStoreProfile(); for (const source of backgroundSources) void loadBackgrounds(source);
async function loadInitialProduct() {
  if (restored) return;
  const params = new URLSearchParams(location.search);
  if (params.has('selection')) {
    try {
      const batch = await loadCampaignSelection(location.search, url => fetchJson(url, AbortSignal.timeout(15000)));
      const perPage = selectionLimit();
      const capacity = perPage * PAGE_LIMIT;
      const included = batch.items.slice(0, capacity);
      const pages = [];
      for (let index = 0; index < included.length; index += perPage) {
        const selection = included.slice(index, index + perPage).map(item => ({
          product: item.product, price: item.price || '', originalPrice: item.originalPrice || '',
          ...(isPriceTag ? { offerType: 'price', payQuantity: '1', takeQuantity: '3', bundlePrice: '' } : {}),
        }));
        pages.push(isPriceTag
          ? { selection, title: 'OFERTA', sheetLayout: DEFAULT_PRICE_TAG_LAYOUT }
          : { selection, title: 'Ofertas da semana', layout: 'vitrine' });
      }
      const firstPage = pager?.pages?.replaceAll(pages, 0);
      if (!firstPage) throw new Error('NÃ£o foi possÃ­vel guardar a seleÃ§Ã£o neste navegador. Libere espaÃ§o e tente novamente.');
      draftReady = true;
      applyPage(firstPage);
      const overflow = batch.items.length - included.length;
      state.initialProductError = `${included.length} produtos da campanha carregados em ${pages.length} ${pages.length === 1 ? 'pÃ¡gina' : 'pÃ¡ginas'}, com os preÃ§os da oferta.`
        + (overflow ? ` ${overflow} produtos ficaram de fora pelo limite de ${PAGE_LIMIT} pÃ¡ginas.` : '');
      invalidatePreview();
    } catch (error) {
      draftReady = true;
      state.initialProductError = error.message;
      invalidatePreview();
    }
    return;
  }
  const id = params.get('productId');
  if (!id) return;
  try {
    const product = await fetchJson(`/api/products/${encodeURIComponent(id)}`);
    if (!isPriceTag && !product.imagem_local_url) throw new Error('Este produto ainda não tem imagem. Selecione outro produto no catálogo.');
    state.selection = addProduct(state.selection, product); renderSelected(); renderResults();
  } catch (error) { state.initialProductError = error.message; }
  finally { draftReady = true; invalidatePreview(); }
}
void loadInitialProduct();
