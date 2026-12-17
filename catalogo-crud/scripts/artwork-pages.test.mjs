import assert from 'node:assert/strict';
import test from 'node:test';
import { createArtworkDraftStore, readArtworkDraft, writeArtworkDraft, lockArtworkDrafts } from '../public/js/features/artwork-draft.js';
import {
  PAGE_LIMIT, artworkItems, convertArtwork, createArtworkPages, readArtworkDocument, saveConvertedArtwork,
} from '../public/js/features/artwork-pages.js';
import { createA4PdfPages } from '../public/js/features/a4/pdf.js';
import { memoryStorage } from './fixtures/artwork-draft.mjs';

const product = (id, image = true) => ({ id, nome: `Produto ${id}`, subtitulo: 'Caixa', fabricante: 'Marca',
  ...(image ? { imagem_local_url: `/produto-${id}.webp` } : {}) });
const story = (id, price = '9,90', extra = {}) => ({ compositionMode: 'single', compositionChosen: true, selectedProduct: product(id), price, ...extra });

test('pages keep the live draft in place, and add, duplicate, move and remove whole pages', () => {
  const storage = memoryStorage();
  const background = { arquivo: 'fundo.png', url: '/fundo.png', nome: 'Fundo' };
  writeArtworkDraft('stories', story(1, '1,00', { selectedBackground: background, backgroundChosen: true, validityDate: '2026-12-31' }), '||', storage);
  const pages = createArtworkPages('stories', { storage });
  assert.equal(pages.count, 1);

  const blank = pages.add();
  assert.equal(pages.current, 1);
  assert.equal(blank.selectedProduct, null);
  assert.equal(blank.selectedBackground.arquivo, 'fundo.png', 'a new page keeps the background and validity');
  assert.equal(blank.validityDate, '2026-12-31');
  assert.equal(readArtworkDraft('stories', storage).data.selectedProduct, null, 'the editor opens the new page');

  // The editor edits page 2 through its own draft.
  createArtworkDraftStore('stories', { storage }).save(story(2, '2,00'));
  const copy = pages.add({ duplicate: true });
  assert.equal(copy.selectedProduct.id, 2);
  assert.deepEqual(pages.pages().map(page => page.selectedProduct?.id), [1, 2, 2]);

  assert.equal(pages.move(-1), true);
  assert.equal(pages.current, 1);
  assert.equal(pages.go(0).selectedProduct.id, 1);
  assert.equal(pages.remove().selectedProduct.id, 2);
  assert.deepEqual(pages.pages().map(page => page.price), ['2,00', '2,00']);

  // Reopening the editor restores the same document and page.
  const reopened = createArtworkPages('stories', { storage });
  assert.equal(reopened.count, 2);
  assert.equal(reopened.current, 0);
  assert.equal(pages.remove().selectedProduct.id, 2);
  assert.equal(pages.remove(), null, 'the last page cannot be removed');
});

test('a different catalogue link starts a new document, a refresh of the same link keeps it', () => {
  const storage = memoryStorage();
  const pages = createArtworkPages('a4', { storage, search: '?productId=1' });
  pages.add(); pages.add();
  assert.equal(createArtworkPages('a4', { storage, search: '?productId=1' }).count, 3);
  assert.equal(createArtworkPages('a4', { storage }).count, 3);
  assert.equal(createArtworkPages('a4', { storage, search: '?productId=2' }).count, 1);
  assert.throws(() => createArtworkPages('indoor-h', { storage }), /páginas/);
});

test('page limit is respected', () => {
  const storage = memoryStorage();
  const pages = createArtworkPages('feed', { storage });
  for (let index = 1; index < PAGE_LIMIT; index++) assert.ok(pages.add());
  assert.equal(pages.canAdd, false);
  assert.equal(pages.add(), null);
});

test('stories pages become A4 pages and price tags, keeping prices, names and every product', () => {
  const pages = Array.from({ length: 23 }, (_, index) => story(index + 1, `${index + 1},00`,
    index === 0 ? { useOriginalPrice: true, originalPrice: '50,00', validityDate: '2026-12-24' } : {}));
  pages[1] = { ...pages[1], compositionMode: 'two-products', secondaryProduct: product(99), secondaryPrice: '3,30' };
  const a4 = convertArtwork('stories', pages, 'a4');
  assert.equal(a4.products, 24);
  assert.deepEqual(a4.pages.map(page => page.selection.length), [20, 4]);
  assert.equal(a4.pages[0].selection[0].originalPrice, '50,00');
  assert.equal(a4.pages[0].selection[2].product.id, 99);
  assert.equal(a4.pages[0].selection[2].price, '3,30');
  assert.equal(a4.pages[0].validityDate, '2026-12-24');
  assert.equal(a4.pages[0].selection[0].product.fabricante, 'Marca', 'catalogue fields travel with the product');

  const tags = convertArtwork('a4', a4.pages, 'precificador');
  assert.deepEqual(tags.pages.map(page => page.selection.length), [6, 6, 6, 6]);
  assert.equal(tags.pages[0].selection[0].offerType, 'price');
  assert.equal(tags.pages[0].title, 'OFERTA');

  const back = convertArtwork('precificador', tags.pages, 'feed');
  assert.equal(back.pages.length, 24);
  assert.equal(back.pages[0].useOriginalPrice, true);
  assert.equal(back.pages[0].price, '1,00');
});

test('combos keep their shared price, Stories and Feed keep compositions, Indoor keeps five products', () => {
  const combo = { ...story(1, '20,00'), compositionMode: 'combo', secondaryProduct: product(2), freeText: 'Leve os dois' };
  assert.deepEqual(artworkItems('stories', [combo]).map(item => item.price), ['20,00', '']);
  const feed = convertArtwork('stories', [combo, story(3)], 'feed');
  assert.equal(feed.pages.length, 2);
  assert.equal(feed.pages[0].compositionMode, 'combo');
  assert.equal(feed.pages[0].secondaryProduct.id, 2);
  assert.equal(feed.pages[0].freeText, 'Leve os dois');
  assert.equal(feed.pages[0].selectedBackground, null, 'each format has its own backgrounds');

  const indoor = convertArtwork('a4', [{ selection: Array.from({ length: 8 }, (_, index) => ({ product: product(index + 1), price: '1,00' })) }], 'indoor-h');
  assert.equal(indoor.pages.length, 1);
  assert.equal(indoor.products, 5);
  assert.equal(indoor.overflow, 3);
});

test('formats that need photos report products without an image', () => {
  const tags = [{ selection: [{ product: product(1) }, { product: product(2, false) }] }];
  const stories = convertArtwork('precificador', tags, 'stories');
  assert.equal(stories.products, 1);
  assert.equal(stories.skippedNoImage, 1);
  assert.equal(convertArtwork('stories', [story(1)], 'precificador').skippedNoImage, 0);
});

test('a conversion replaces the target document and opens it on its first page', () => {
  const storage = memoryStorage();
  writeArtworkDraft('feed', story(7), '?productId=7', storage);
  const { pages } = convertArtwork('stories', [story(1), story(2)], 'feed');
  assert.equal(saveConvertedArtwork('feed', pages, storage), true);
  assert.deepEqual(readArtworkDocument('feed', storage).map(page => page.selectedProduct.id), [1, 2]);
  assert.equal(createArtworkDraftStore('feed', { storage }).load().selectedProduct.id, 1);
  const indoor = convertArtwork('feed', pages, 'indoor-h');
  saveConvertedArtwork('indoor-h', indoor.pages, storage);
  assert.deepEqual(readArtworkDocument('indoor-h', storage)[0].selection.map(entry => entry.product.id), [1, 2]);
});

test('a multi-page PDF has one A4 page per artwork page, each with its orientation', async () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const blob = createA4PdfPages([{ jpeg, width: 10, height: 14 }, { jpeg, width: 14, height: 10, orientation: 'landscape' }]);
  const text = Buffer.from(await blob.arrayBuffer()).toString('latin1');
  assert.match(text, /\/Kids \[3 0 R 6 0 R\] \/Count 2/);
  assert.deepEqual([...text.matchAll(/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(match => Number(match[1]) < Number(match[2])), [true, false]);
  const xref = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.equal(text.slice(xref, xref + 4), 'xref');
  for (const [, offset, id] of text.slice(xref).matchAll(/(\d{10}) 00000 n /g).map((match, index) => [match, match[1], index + 1])) {
    assert.ok(text.slice(Number(offset)).startsWith(`${id} 0 obj`));
  }
});

// Runs last: the lock lasts for the page (module) lifetime.
test('a locked draft store does not overwrite the page about to open', () => {
  const storage = memoryStorage();
  const store = createArtworkDraftStore('precificador', { storage });
  store.save({ selection: [{ product: product(1) }] });
  lockArtworkDrafts();
  assert.equal(store.save({ selection: [] }), false);
  assert.equal(readArtworkDraft('precificador', storage).data.selection.length, 1);
});
