import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { getBackgroundBadgeTheme } from '../public/js/features/stories/background-theme.js';
import * as model from '../public/js/features/indoor/model.js';
import * as renderer from '../public/js/features/indoor/renderer.js';
import { bindPriceInput } from '../public/js/features/stories/price-input.js';
import { loadArtworkSelection } from '../public/js/features/campanha/artwork.js';
import { loadCampaignSelection, saveCampaignSelection } from '../public/js/features/campanha/selection.js';
import { createArtworkDraftStore, findDraftBackground } from '../public/js/features/artwork-draft.js';
import { initEditorLibrary } from '../public/js/features/editor-library.js';
import { memoryStorage } from './fixtures/artwork-draft.mjs';

const [markup, moduleSource] = await Promise.all([
  readFile(new URL('../public/indoor-h.html', import.meta.url), 'utf8'),
  readFile(new URL('../public/js/features/indoor/editor.js', import.meta.url), 'utf8'),
]);
// Run the real controller with the real model and price input. Browser facilities
// are simulated; renderer and MP4 encoding have their own executable test suites.
const script = moduleSource.replace(/^import .+;\r?$/gm, '')
  .replace("await import('../stories/video-export.js')", 'await importVideo()');

class Element {
  constructor(tagName = 'div') {
    this.tagName = tagName.toLowerCase();
    this.children = [];
    this.dataset = {};
    this.attributes = new Map();
    this.listeners = new Map();
    this.hidden = false;
    this.disabled = false;
    this.textContent = '';
    this.value = '';
    this.clickCount = 0;
    const classes = new Set();
    this.classList = {
      toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
      contains: (name) => classes.has(name),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
    };
  }
  append(...children) { this.children.push(...children); }
  after(node) { this.nextSibling = node; }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  removeAttribute(name) { this.attributes.delete(name); delete this[name]; }
  addEventListener(type, callback) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(callback);
  }
  dispatch(type, detail = {}) {
    const event = { target: this, ...detail };
    for (const callback of this.listeners.get(type) || []) callback(event);
  }
  click() { if (!this.disabled) { this.clickCount += 1; this.dispatch('click'); } }
  focus() { this.focused = true; if (this.ownerDocument) this.ownerDocument.activeElement = this; }
  contains(node) { return node === this || this.descendants().includes(node); }
  setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }
  getContext() { return { canvas: this }; }
  querySelectorAll(selector) {
    const matches = (node) => {
      if (selector.endsWith(':not(:disabled)') && node.disabled) return false;
      const simple = selector.replace(':not(:disabled)', '');
      if (simple === 'button') return node.tagName === 'button';
      if (selector === 'button' || selector === 'input') return node.tagName === selector;
      const data = selector.match(/^\[data-product-id="([^"]+)"\]$/);
      if (data) return node.dataset.productId === data[1];
      const move = simple.match(/^\[data-move="([^"]+)"\]$/);
      if (move) return node.dataset.move === move[1];
      const tier = selector.match(/^\[data-tier="([^"]+)"\]$/);
      if (tier) return node.dataset.tier === tier[1];
      if (simple.startsWith('.')) return (node.className || '').split(' ').includes(simple.slice(1));
      const attribute = selector.match(/^\[([^=]+)="([^"]+)"\]$/);
      return attribute ? node.getAttribute(attribute[1]) === attribute[2] : false;
    };
    const descendants = this.children.flatMap((child) => [child, ...child.descendants()]);
    return descendants.filter(matches);
  }
  descendants() { return this.children.flatMap((child) => [child, ...child.descendants()]); }
  querySelector(selector) {
    const classDescendant = selector.match(/^(\.[\w-]+) (.+)$/);
    if (classDescendant) return this.querySelector(classDescendant[1])?.querySelector(classDescendant[2]) ?? null;
    const descendantInput = selector.match(/^(\[data-product-id="[^"]+"\]) input$/);
    if (descendantInput) return this.querySelector(descendantInput[1])?.querySelector('input') ?? null;
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((accept, fail) => { resolve = accept; reject = fail; });
  return { promise, resolve, reject };
}

const flush = async () => {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
};
const products = Array.from({ length: 6 }, (_, index) => ({
  id: index + 1, nome: `Produto ${index + 1}`, imagem_local_url: `/assets/imagens/produto-${index + 1}.png`,
}));
const backgrounds = [{ nome: 'Campanha TV', url: '/assets/camas-indoor-h/campanha.png' }];
const productPage = (items = products, page = 1, totalPages = 1) => ({
  items, pagination: { page, total: items.length * totalPages, totalPages },
});

async function openEditor(t, options = {}) {
  // Missing HTML controls must fail the same way they would in the browser.
  const elements = new Map();
  for (const [tag, name] of markup.matchAll(/<([a-z][a-z0-9]*)\b[^>]*>/gi)) {
    const node = new Element(name);
    const id = tag.match(/\bid="([^"]+)"/)?.[1];
    node.hidden = /\bhidden(?:\s|[=>])/.test(tag);
    node.disabled = /\bdisabled(?:\s|[=>])/.test(tag);
    node.value = tag.match(/\bvalue="([^"]*)"/)?.[1] ?? '';
    for (const [, attribute, value] of tag.matchAll(/\b(aria-expanded|aria-controls|width|height)="([^"]+)"/g)) {
      if (attribute.startsWith('aria-')) node.setAttribute(attribute, value);
      else node[attribute] = Number(value);
    }
    if (id) elements.set(id, node);
  }
  const document = new Element('document');
  document.getElementById = (id) => elements.get(id) ?? null;
  document.querySelectorAll = () => [];
  document.createElement = (tag) => { const node = new Element(tag); node.ownerDocument = document; return node; };
  for (const node of elements.values()) node.ownerDocument = document;
  for (const [parent, children] of Object.entries({
    'products-content': ['search', 'results'], 'selection-panel': ['selected', 'selected-heading'],
    'background-content': ['backgrounds', 'reload-backgrounds'],
  })) elements.get(`indoor-${parent}`).append(...children.map((id) => elements.get(`indoor-${id}`)));
  const window = new Element('window');
  window.location = { search: options.search || '' };
  const media = new Element('media');
  media.matches = Boolean(options.mobile);
  window.matchMedia = () => media;
  window.scrollY = 0;
  window.scrollTo = ({ top }) => { window.scrollY = top; };
  const requests = [];
  const imageRequests = [];
  const paints = [];
  const exports = [];
  const createdUrls = [];
  const revokedUrls = [];
  const timers = new Map();
  const frames = new Map();
  let nextId = 1;
  class FakeImage {
    set src(url) {
      this.url = url;
      this.naturalWidth = 1920;
      this.naturalHeight = 1080;
      imageRequests.push(url);
      queueMicrotask(() => {
        if (options.imageLoad) options.imageLoad(this, url);
        else this.onload?.();
      });
    }
  }
  const sandbox = vm.createContext({
    rememberCreatedArtwork: async artwork => {
      assert.equal(artwork.format, 'indoor-h');
      assert.equal(artwork.blob.type, 'video/mp4');
      return 'Salva em Artes criadas.';
    },
    createArtworkDraftStore: (format, config) => createArtworkDraftStore(format, { ...config, storage: options.draftStorage }),
    findDraftBackground,
    mountArtworkPager: () => null,
    initEditorLibrary: options => initEditorLibrary({ root: document, ...options }),
    ...model, bindPriceInput, getBackgroundBadgeTheme, loadArtworkSelection, document, window, Image: FakeImage,
    loadCampaignSelection: (search, request) => loadCampaignSelection(search, request, options.storage),
    AbortController, AbortSignal, DOMException, URLSearchParams, Blob,
    ...renderer,
    drawIndoorFrame: (context, snapshot, seconds) => {
      paints.push({ context, snapshot, seconds });
      return renderer.getCarouselState(seconds, { hasWallpaper: Boolean(snapshot.wallpaper), products: snapshot.products });
    },
    performance: { now: () => 0 },
    requestAnimationFrame: (callback) => { const id = nextId++; frames.set(id, callback); return id; },
    cancelAnimationFrame: (id) => frames.delete(id),
    setTimeout: (callback, duration) => { const id = nextId++; timers.set(id, { callback, duration }); return id; },
    clearTimeout: (id) => timers.delete(id),
    URL: {
      createObjectURL: (blob) => { const url = `blob:indoor-${createdUrls.length}`; createdUrls.push({ url, blob }); return url; },
      revokeObjectURL: (url) => revokedUrls.push(url),
    },
    authFetch: async (url, { signal }) => {
      requests.push({ url, signal });
      const parsed = new URL(url, 'https://local.invalid');
      let body;
      if (parsed.pathname === '/api/products') {
        body = options.products ? await options.products(parsed.searchParams, signal) : productPage();
      } else if (url === '/api/campanhas/active') {
        body = { campaign: options.campaign };
      } else if (url === '/api/campanhas/active/products/1?campaignId=5') {
        body = { product: products[0], priceCents: 3705, backgrounds: options.campaignBackgrounds };
      } else if (url === '/api/indoor-backgrounds') {
        body = { items: options.backgrounds ? await options.backgrounds() : backgrounds };
      } else throw new Error(`Unexpected API URL: ${url}`);
      return { ok: true, status: 200, json: async () => body };
    },
    importVideo: async () => ({
      exportStoryVideo: async (configuration) => {
        exports.push({ ...configuration, width: configuration.canvas.width, height: configuration.canvas.height });
        if (options.exportVideo) return options.exportVideo(configuration);
        configuration.renderFrame(0);
        configuration.renderFrame(configuration.duration - 1 / 30);
        configuration.onProgress(1);
        return new Blob(['MP4 test artifact'], { type: 'video/mp4' });
      },
    }),
  });
  vm.runInContext(script, sandbox, { filename: 'indoor/editor.js' });
  options.duringLoad?.({ window, document });
  t.after(() => window.dispatch('pagehide'));
  await flush();
  const get = (id) => elements.get(`indoor-${id}`);
  const runDebounce = async () => {
    for (const [id, timer] of timers) if (timer.duration === 200) {
      timers.delete(id);
      timer.callback();
    }
    await flush();
  };
  const resize = (mobile) => { media.matches = mobile; media.dispatch('change'); };
  await runDebounce();
  return { get, document, window, resize, requests, imageRequests, paints, exports, createdUrls, revokedUrls, frames, runDebounce };
}

function selectFive(fixture) {
  for (let id = 1; id <= 5; id += 1) fixture.get('results').querySelector(`[data-product-id="${id}"]`).click();
}

test('Indoor autosaves edits before the preview debounce and restores the ordered selection', async t => {
  const draftStorage = memoryStorage();
  const f = await openEditor(t, { draftStorage });
  await openPreview(f);
  let first = f.get('selected').querySelector('[data-product-id="1"]');
  const [original, price] = first.querySelectorAll('input');
  original.value = '4990'; original.dispatch('input');
  price.value = '2990'; price.dispatch('input');
  first.querySelector('[data-tier="20"]').click();
  first = f.get('selected').querySelector('[data-product-id="1"]');
  first.querySelector('[data-move="1"]').click();

  const restored = await openEditor(t, { draftStorage });
  assert.equal(restored.get('selection-count').textContent, '5 / 5');
  assert.equal(restored.get('selected').children[0].dataset.productId, '2');
  const row = restored.get('selected').children[1];
  assert.equal(row.dataset.productId, '1');
  assert.deepEqual(row.querySelectorAll('input').map(input => input.value), ['49,90', '29,90']);
  assert.equal(row.querySelector('[data-tier="20"]').getAttribute('aria-pressed'), 'true');
  assert.equal(restored.get('backgrounds').querySelector('button').getAttribute('aria-pressed'), 'true');
  assert.equal(restored.get('download').disabled, false);
  assert.equal(restored.paints.at(-1).snapshot.products[1].price, 'R$ 29,90');

  for (const selected of [...restored.get('selected').children]) {
    restored.get('selected').querySelector(`[data-product-id="${selected.dataset.productId}"]`)
      .querySelectorAll('button').find(button => button.textContent === 'Remover').click();
  }
  const empty = await openEditor(t, { draftStorage });
  assert.equal(empty.get('selection-count').textContent, '0 / 5');
});

test('Indoor refresh of a campaign link keeps manually edited prices and background', async t => {
  const draftStorage = memoryStorage();
  const search = '?productId=1&campaignId=5';
  const f = await openEditor(t, { draftStorage, search });
  const price = f.get('selected').querySelectorAll('input')[1];
  price.value = '1599'; price.dispatch('input');
  f.get('backgrounds').querySelector('button').click();
  const restored = await openEditor(t, { draftStorage, search });
  assert.equal(restored.get('selected').querySelectorAll('input')[1].value, '15,99');
  assert.equal(restored.get('backgrounds').querySelector('button').getAttribute('aria-pressed'), 'true');
  assert.ok(!restored.requests.some(({ url }) => url.includes('/active/products/')));
});

test('Indoor restores the current background asset and opening after an asset revision', async t => {
  const draftStorage = memoryStorage();
  const old = { arquivo: 'campanha.png', nome: 'Campanha', url: '/campanha.png?v=1' };
  createArtworkDraftStore('indoor-h', { storage: draftStorage }).save({ selection: [{ product: products[0], price: '9,90' }], background: old });
  const current = { ...old, url: '/campanha.png?v=2', wallpaper_url: '/opening.png' };
  const restored = await openEditor(t, { draftStorage, backgrounds: () => [current] });
  assert.ok(restored.imageRequests.includes(current.url));
  assert.ok(restored.imageRequests.includes(current.wallpaper_url));
  const missing = await openEditor(t, { draftStorage, backgrounds: () => [] });
  assert.equal(missing.get('selection-count').textContent, '1 / 5');
  assert.match(missing.get('export-status').textContent, /fundo salvo não está mais disponível/);
});

test('Indoor does not replace a draft while a new linked offer is still loading', async t => {
  const draftStorage = memoryStorage();
  createArtworkDraftStore('indoor-h', { storage: draftStorage }).save({ selection: [{ product: products[1], price: '17,90' }] });
  const previous = [...draftStorage.items.values()][0];
  await openEditor(t, { draftStorage, search: '?productId=1&campaignId=5', duringLoad: ({ document }) => {
    document.hidden = true;
    document.dispatch('visibilitychange');
    assert.equal([...draftStorage.items.values()][0], previous);
    document.hidden = false;
  } });
  assert.equal(createArtworkDraftStore('indoor-h', { storage: draftStorage }).load().selection[0].product.id, 1);
});

test('Indoor keeps the campaign product and price while allowing a partial preview', async t => {
  const f = await openEditor(t, { search: '?productId=1&campaignId=5' });
  assert.equal(f.get('selection-count').textContent, '1 / 5');
  assert.ok(f.get('selected').querySelectorAll('input').some(input => input.value === '37,05'));
  f.get('backgrounds').querySelector('button').click();
  await f.runDebounce();
  assert.equal(f.get('play').disabled, false);
  assert.equal(f.get('download').disabled, true);
});

test('Indoor preselects the campaign background and wallpaper and allows a manual replacement', async t => {
  const campaign = { arquivo: 'campanha.png', nome: 'Campanha TV', url: '/campanha.png', wallpaper_url: '/campanha-wallpaper.png' };
  const f = await openEditor(t, { search: '?productId=1&campaignId=5', campaignBackgrounds: { 'indoor-h': campaign.arquivo },
    backgrounds: async () => [...backgrounds, campaign] });
  assert.equal(f.get('backgrounds').querySelectorAll('button')[1].getAttribute('aria-pressed'), 'true');
  assert.ok(f.imageRequests.includes(campaign.wallpaper_url));
  for (let id = 2; id <= 5; id++) f.get('results').querySelector('[data-product-id="' + id + '"]').click();
  await f.runDebounce();
  assert.equal(f.get('download').disabled, false);
  f.get('backgrounds').querySelector('button').click();
  await f.runDebounce();
  assert.equal(f.get('backgrounds').querySelectorAll('button')[0].getAttribute('aria-pressed'), 'true');
  assert.equal(f.paints.at(-1).snapshot.wallpaper, null);
});

test('Indoor keeps campaign prices and reports a removed linked background', async t => {
  const f = await openEditor(t, { search: '?productId=1&campaignId=5', campaignBackgrounds: { 'indoor-h': 'removed.png' } });
  for (let id = 2; id <= 5; id++) f.get('results').querySelector('[data-product-id="' + id + '"]').click();
  assert.match(f.get('export-status').textContent, /não está mais disponível/);
  assert.equal(f.get('download').disabled, true);
  assert.ok(f.get('selected').querySelectorAll('input').some(input => input.value === '37,05'));
  f.get('backgrounds').querySelector('button').click();
  await f.runDebounce();
  assert.equal(f.get('download').disabled, false);
});

async function openPreview(fixture) {
  selectFive(fixture);
  fixture.get('backgrounds').querySelector('button').click();
  await fixture.runDebounce();
}

test('background and products can be chosen freely with live preview and five-product export validation', async t => {
  const f = await openEditor(t);
  const query = new URL(f.requests[0].url, 'https://local.invalid').searchParams;
  assert.equal(query.get('status'), 'ativo');
  assert.equal(query.get('imagem'), 'com');
  assert.equal(query.get('pageSize'), '18');
  assert.ok(f.requests.some(request => request.url === '/api/indoor-backgrounds'));
  for (const panel of ['products-panel', 'background-panel', 'preview-panel', 'selection-panel']) assert.equal(f.get(panel).hidden, false);
  f.get('backgrounds').querySelector('button').click();
  assert.equal(f.get('play').disabled, true);
  for (let id = 1; id <= 4; id++) f.get('results').querySelector('[data-product-id="' + id + '"]').click();
  await f.runDebounce();
  assert.equal(f.get('download').disabled, true);
  assert.equal(f.get('play').disabled, false);
  assert.equal(f.paints.at(-1).snapshot.products.length, 4);
  f.get('results').querySelector('[data-product-id="5"]').click();
  await f.runDebounce();
  assert.equal(f.get('selection-count').textContent, '5 / 5');
  assert.equal(f.get('results').querySelector('[data-product-id="6"]').disabled, true);
  assert.equal(f.get('download').disabled, false);
  assert.equal(f.imageRequests.length, 6);
  assert.equal(f.get('scenes').children.length, 5);
  f.get('scenes').children[4].click();
  assert.equal(f.paints.at(-1).seconds, 40);
  f.get('play').click();
  assert.equal(f.frames.size, 1);
  f.document.hidden = true;
  f.document.dispatch('visibilitychange');
  assert.equal(f.frames.size, 0);
});

for (const mobile of [false, true]) test('collapsible panels retain selections, prices and preview on ' + (mobile ? 'mobile' : 'desktop'), async t => {
  const f = await openEditor(t, { mobile });
  await openPreview(f);
  const price = f.get('selected').querySelector('input');
  price.value = '1290';
  price.dispatch('input');
  await f.runDebounce();
  for (const name of ['products', 'background']) {
    f.get(name + '-toggle').click();
    assert.equal(f.get(name + '-content').hidden, true);
    assert.equal(f.get(name + '-toggle').getAttribute('aria-expanded'), 'false');
    assert.equal(f.get('preview-panel').hidden, false);
    assert.equal(f.get('download').disabled, false);
    f.get(name + '-toggle').click();
    assert.equal(f.get(name + '-content').hidden, false);
    assert.equal(f.get(name + '-toggle').getAttribute('aria-expanded'), 'true');
  }
  f.get('selected').querySelector('[data-product-id="1"]').querySelector('[data-move="1"]').click();
  await f.runDebounce();
  assert.equal(f.get('selected').children[1].dataset.productId, '1');
  assert.equal(f.get('selected').children[1].querySelector('input').value, '12,90');
  assert.equal(f.document.activeElement.tagName, 'button');
  assert.equal(f.paints.at(-1).snapshot.products[1].originalPrice, 'R$ 12,90');
  f.resize(!mobile);
  assert.equal(f.get('selection-panel').hidden, false);
});

test('removing products updates the preview and clears it when the selection becomes empty', async t => {
  const f = await openEditor(t);
  await openPreview(f);
  f.get('results').querySelector('[data-product-id="5"]').click();
  await f.runDebounce();
  assert.equal(f.get('download').disabled, true);
  assert.equal(f.get('play').disabled, false);
  assert.equal(f.paints.at(-1).snapshot.products.length, 4);
  for (let id = 1; id <= 4; id++) f.get('results').querySelector(`[data-product-id="${id}"]`).click();
  await f.runDebounce();
  assert.equal(f.get('play').disabled, true);
  assert.equal(f.get('preview-loading').hidden, false);
  assert.equal(f.get('scenes').children.length, 0);
  assert.equal(f.get('time').value, '0');
});

test('live duration edits preserve the playback position and refreshing backgrounds gates export', async t => {
  const refresh = deferred();
  let requests = 0;
  const f = await openEditor(t, { backgrounds: () => ++requests === 1 ? backgrounds : refresh.promise });
  await openPreview(f);
  f.get('scenes').children[1].click();
  f.get('selected').querySelector('[data-tier="20"]').click();
  assert.equal(f.get('download').disabled, true);
  await f.runDebounce();
  assert.equal(f.get('download').disabled, false);
  assert.equal(f.get('duration').textContent, '60 segundos');
  assert.equal(f.paints.at(-1).seconds, 10);
  f.get('reload-backgrounds').click();
  assert.equal(f.get('download').disabled, true);
  f.get('download').click();
  assert.equal(f.exports.length, 0);
  refresh.resolve(backgrounds);
  await flush();
  assert.equal(f.get('download').disabled, false);
});

test('empty background inventory blocks export and recovers after refreshing', async t => {
  let items = [];
  const f = await openEditor(t, { backgrounds: () => items });
  selectFive(f);
  assert.equal(f.get('download').disabled, true);
  assert.equal(f.get('reload-backgrounds').hidden, false);
  assert.match(f.get('backgrounds').children[0].textContent, /Ainda não há fundos/);
  items = backgrounds;
  f.get('reload-backgrounds').click();
  await flush();
  f.get('backgrounds').querySelector('button').click();
  await f.runDebounce();
  assert.equal(f.get('download').disabled, false);
});

test('failed product images prevent export and retry reloads only the failed image', async (t) => {
  let failing = true;
  const f = await openEditor(t, { imageLoad(image, url) {
    if (failing && url === products[2].imagem_local_url) image.onerror?.();
    else image.onload?.();
  } });
  await openPreview(f);
  assert.equal(f.get('download').disabled, true);
  assert.equal(f.get('play').disabled, true);
  assert.equal(f.get('retry-preview').hidden, false);
  assert.match(f.get('preview-loading').textContent, /Não foi possível carregar/);
  f.get('download').click();
  assert.equal(f.exports.length, 0);
  failing = false;
  f.get('retry-preview').click();
  await flush();
  assert.equal(f.get('download').disabled, false);
  assert.equal(f.imageRequests.length, 7);
  assert.equal(f.imageRequests.at(-1), products[2].imagem_local_url);
});

test('editing a price invalidates the preview and revokes the previous MP4 before regenerating', async (t) => {
  const f = await openEditor(t);
  await openPreview(f);
  f.get('download').click();
  await flush();
  assert.equal(f.exports.length, 1);
  assert.equal(f.exports[0].width, 1920);
  assert.equal(f.exports[0].duration, 50);
  assert.equal(f.exports[0].height, 1080);
  assert.deepEqual(f.exports[0].motionRanges, renderer.getIndoorMotionRanges({ products: Array.from({ length: 5 }, () => ({ duration: 10 })) }));
  assert.equal(f.get('download-link').hidden, false);
  assert.equal(f.get('download-link').clickCount, 1);
  assert.match(f.get('download-link').download, /^studiovida-indoor-h-.*\.mp4$/);
  assert.equal(f.get('export-progress').hidden, true);
  assert.equal(f.exports[0].canvas.width, 0, 'Export releases its temporary canvas');
  const input = f.get('selected').querySelector('input');
  input.value = '1290';
  input.dispatch('input');
  const promotional = f.get('selected').querySelectorAll('input')[1];
  promotional.value = '990';
  promotional.dispatch('input');
  assert.equal(input.value, '12,90');
  assert.equal(f.get('download').disabled, true);
  assert.equal(f.get('download-link').hidden, true);
  assert.equal(f.get('download-link').href, undefined);
  assert.deepEqual(f.revokedUrls, [f.createdUrls[0].url]);
  await f.runDebounce();
  await flush();
  assert.equal(f.get('download').disabled, false);
  assert.equal(f.paints.at(-1).snapshot.products[0].originalPrice, 'R$ 12,90');
  assert.equal(f.paints.at(-1).snapshot.products[0].price, 'R$ 9,90');
  assert.equal(f.exports[0].signal.aborted, false);
});

test('cancelling export aborts the encoder, prevents download and restores the preview controls', async (t) => {
  const f = await openEditor(t, { exportVideo: ({ signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')), { once: true });
  }) });
  await openPreview(f);
  f.get('download').click();
  await flush();
  assert.equal(f.exports.length, 1);
  assert.equal(f.get('download').disabled, true);
  assert.equal(f.get('search').disabled, true);
  assert.ok(f.get('backgrounds').querySelectorAll('button').every(node => node.disabled));
  assert.ok(f.get('selected').querySelectorAll('input').every(node => node.disabled));
  assert.ok(f.get('selected').querySelectorAll('button').every(node => node.disabled));
  assert.equal(f.get('cancel-export').hidden, false);
  f.get('cancel-export').click();
  await flush();
  assert.equal(f.exports[0].signal.aborted, true);
  assert.equal(f.createdUrls.length, 0);
  assert.equal(f.get('download').disabled, false);
  assert.equal(f.get('search').disabled, false);
  assert.equal(f.get('cancel-export').hidden, true);
  assert.equal(f.get('export-progress').hidden, true);
  assert.match(f.get('export-status').textContent, /Exportação cancelada/);
  assert.equal(f.get('export-status').classList.contains('is-error'), false);
});

test('out-of-order search responses cannot replace results from the latest query', async (t) => {
  const old = deferred();
  const latest = deferred();
  const f = await openEditor(t, { products: (params) => {
    if (params.get('q') === 'antiga') return old.promise;
    if (params.get('q') === 'nova') return latest.promise;
    return productPage();
  } });
  f.get('results').querySelector('[data-product-id="1"]').click();
  f.get('search').value = 'antiga';
  f.get('search').dispatch('input');
  await f.runDebounce();
  const oldRequest = f.requests.at(-1);
  f.get('search').value = 'nova';
  f.get('search').dispatch('input');
  assert.equal(oldRequest.signal.aborted, true);
  await f.runDebounce();
  latest.resolve(productPage([products[4]]));
  await flush();
  old.resolve(productPage([products[1]]));
  await flush();
  assert.equal(f.get('results').children.length, 1);
  assert.equal(f.get('results').children[0].dataset.productId, '5');
  assert.equal(f.get('selection-count').textContent, '1 / 5', 'Searching retains the existing selection');
  assert.equal(f.get('results').getAttribute('aria-busy'), 'false');
});

test('editing while images load cannot restore a stale exportable snapshot', async (t) => {
  const loading = [];
  const f = await openEditor(t, { imageLoad: (image) => loading.push(image) });
  await openPreview(f);
  assert.equal(loading.length, 6);
  assert.equal(f.get('download').disabled, true);
  f.get('selected').querySelector('input').value = '999';
  f.get('selected').querySelector('input').dispatch('input');
  for (const image of loading) image.onload?.();
  await flush();
  assert.equal(f.get('download').disabled, true);
  assert.equal(f.paints.length, 0);
  await f.runDebounce();
  await flush();
  assert.equal(f.get('download').disabled, false);
  assert.equal(f.paints.at(-1).snapshot.products[0].originalPrice, 'R$ 9,99');
});

const campaign = {
  ...backgrounds[0], wallpaper_url: '/indoor-backgrounds/campanha-wallpaper.webp?v=1',
  wallpaper_preview_url: '/indoor-backgrounds/campanha-wallpaper.webp?v=1&variant=render-v1',
};

test('campaign wallpaper is loaded into preview and export with matching scene offsets and duration', async t => {
  const f = await openEditor(t, { backgrounds: () => [campaign] });
  await openPreview(f);
  assert.ok(f.imageRequests.includes(campaign.wallpaper_preview_url));
  assert.equal(f.imageRequests.length, 7);
  assert.equal(f.paints.at(-1).snapshot.wallpaper.url, campaign.wallpaper_preview_url);
  assert.equal(f.get('scenes').children.length, 6);
  assert.equal(f.get('scenes').children[0].getAttribute('aria-pressed'), 'true');
  assert.equal(f.get('duration').textContent, '53 segundos');
  assert.equal(Number(f.get('time').max), 53 - 1 / 30);
  assert.equal(f.get('time-label').textContent, '0,0 / 53 s');
  for (let index = 0; index < 5; index++) {
    const scene = f.get('scenes').children[index + 1];
    scene.click();
    assert.equal(f.paints.at(-1).seconds, 3 + index * 10);
    assert.equal(scene.getAttribute('aria-pressed'), 'true');
    assert.equal(f.get('scenes').children[0].getAttribute('aria-pressed'), 'false');
  }
  f.get('scenes').children[0].click();
  assert.equal(f.paints.at(-1).seconds, 0);
  f.get('time').value = '100';
  f.get('time').dispatch('input');
  assert.equal(f.paints.at(-1).seconds, 53 - 1 / 30);
  f.get('download').click();
  await flush();
  assert.equal(f.exports[0].duration, 53);
  assert.equal(f.paints.at(-1).snapshot.wallpaper.url, campaign.wallpaper_preview_url);
  assert.equal(f.paints.at(-1).seconds, 53 - 1 / 30);
});

test('per-product exposure tiers change the timeline and confirm the choice visually', async t => {
  const f = await openEditor(t, { backgrounds: () => [campaign] });
  selectFive(f);
  const rowOne = f.get('selected').querySelector('[data-product-id="1"]');
  for (const tier of ['10', '15', '20']) {
    const option = rowOne.querySelector(`[data-tier="${tier}"]`);
    assert.ok(option, `the ${tier}-second tier exists`);
    assert.equal(option.className, 'indoor-duration-tier', 'tier buttons carry the styled class');
  }
  assert.equal(rowOne.querySelector('[data-tier="10"]').getAttribute('aria-pressed'), 'true');

  rowOne.querySelector('[data-tier="20"]').click();
  const chosen = f.get('selected').querySelector('[data-product-id="1"]').querySelector('[data-tier="20"]');
  assert.equal(chosen.getAttribute('aria-pressed'), 'true', 'the chosen tier is marked as pressed');
  assert.equal(chosen.classList.contains('is-confirmed'), true, 'the pulse animation class is applied');
  assert.equal(f.document.activeElement.dataset.tier, '20', 'focus follows the chosen tier');
  assert.match(f.get('export-status').textContent, /Produto 1: 20 segundos na TV · vídeo com 60 s\./);
  assert.equal(f.get('download').disabled, true, 'changing a tier invalidates the current preview');

  f.get('selected').querySelector('[data-product-id="3"]').querySelector('[data-tier="15"]').click();
  assert.match(f.get('export-status').textContent, /Produto 3: 15 segundos na TV · vídeo com 65 s\./);
  const statusAfterChoice = f.get('export-status').textContent;
  f.get('selected').querySelector('[data-product-id="3"]').querySelector('[data-tier="15"]').click();
  assert.equal(f.get('export-status').textContent, statusAfterChoice, 're-selecting the same tier keeps the message');

  await flush();
  f.get('backgrounds').querySelector('button').click();
  await f.runDebounce();
  await flush();
  // 20 + 10 + 15 + 10 + 10 = 65 seconds of offers plus the 3-second opening.
  assert.equal(f.get('duration').textContent, '68 segundos');
  assert.equal(f.get('sequence').textContent, 'Abertura de 3 s + 5 produtos · 20 + 10 + 15 + 10 + 10 s');
  assert.equal(Number(f.get('time').max), 68 - 1 / 30);
  const sceneStarts = [3, 23, 33, 48, 58];
  for (let index = 0; index < 5; index++) {
    const scene = f.get('scenes').children[index + 1];
    scene.click();
    assert.equal(f.paints.at(-1).seconds, sceneStarts[index]);
  }
  f.get('download').click();
  await flush();
  assert.equal(f.exports[0].duration, 68);
  assert.equal(f.paints.at(-1).seconds, 68 - 1 / 30);
});

test('a broken wallpaper blocks export and retries only that image', async t => {
  let failing = true;
  const f = await openEditor(t, {
    backgrounds: () => [campaign],
    imageLoad(image, url) {
      if (failing && url === campaign.wallpaper_preview_url) image.onerror?.();
      else image.onload?.();
    },
  });
  await openPreview(f);
  assert.equal(f.get('download').disabled, true);
  assert.equal(f.get('retry-preview').hidden, false);
  assert.equal(f.paints.length, 0);
  failing = false;
  f.get('retry-preview').click();
  await flush();
  assert.equal(f.get('download').disabled, false);
  assert.equal(f.imageRequests.length, 8);
  assert.equal(f.imageRequests.at(-1), campaign.wallpaper_preview_url);
});

test('refreshing a replaced wallpaper invalidates the selected campaign and previous download', async t => {
  let items = [campaign];
  const f = await openEditor(t, { backgrounds: () => items });
  await openPreview(f);
  f.get('download').click();
  await flush();
  items = [{ ...campaign, wallpaper_url: '/indoor-backgrounds/campanha-wallpaper.webp?v=2' }];
  f.get('reload-backgrounds').click();
  await flush();
  assert.equal(f.get('download').disabled, true);
  assert.equal(f.get('download-link').hidden, true);
  assert.equal(f.revokedUrls.length, 1);
});

for (const count of [1, 6]) test('Indoor exports all ' + count + ' selected campaign offers with prices and background', async t => {
  const entries = new Map();
  const storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) };
  const items = products.slice(0, count).map(product => ({ productId: product.id, name: product.nome, available: true, imageUrl: product.imagem_local_url, priceCents: 3705 }));
  const token = saveCampaignSelection(5, items.map(item => item.productId), storage);
  const f = await openEditor(t, { search: '?selection=' + token, storage,
    campaign: { id: 5, name: 'Campanha', items, backgrounds: { 'indoor-h': 'campaign.png' } },
    backgrounds: async () => [{ ...backgrounds[0], arquivo: 'campaign.png' }],
  });
  assert.equal(f.get('selected').children.length, count);
  await f.runDebounce();
  await flush();
  assert.equal(f.get('download').disabled, false);
  assert.equal(f.paints.at(-1).snapshot.products.length, count);
  assert.ok(f.paints.at(-1).snapshot.products.every(entry => entry.price === 'R$ 37,05'));
  f.get('download').click();
  await flush();
  assert.equal(f.exports[0].duration, count * 10);
  assert.equal(f.get('download-link').hidden, false);
});
