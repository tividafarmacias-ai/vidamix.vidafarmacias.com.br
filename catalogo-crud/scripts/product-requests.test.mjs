import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
import { requestFixture, customer, admin } from './fixtures/product-requests.mjs';
import { initializeSchema } from '../src/database/catalog-database.mjs';
import { createProductService } from '../src/modules/products/product-service.mjs';
import { createProductRequestService } from '../src/modules/product-requests/product-request-service.mjs';
import { getAppScreen, getHeaderDestinations } from '../public/js/app-shell.js';
import { loginDestination } from '../public/js/login.js';

async function fixture(t, options) {
  const app = await requestFixture(options);
  t.after(() => app.close());
  return app;
}
const json = (headers, payload) => ({ method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
const photo = async () => ({ buffer: await sharp({ create: { width: 10, height: 12, channels: 4, background: '#084f98' } }).png().toBuffer() });

test('clients submit any single known field; empty/invalid inputs fail without creating a product', async t => {
  const app = await fixture(t);
  for (const data of [{}, { nome: '  ', observacoes: '\n' }, [], null, { nome: {} }, { observacoes: 'a'.repeat(4001) }]) {
    await assert.rejects(app.service.create(customer, data), error => error.statusCode === 400);
  }
  for (const field of ['nome', 'ean', 'subtitulo', 'fabricante', 'categoria_produtos', 'grupo', 'principio_ativo', 'observacoes']) {
    const item = await app.service.create(customer, { [field]: '  Informação parcial  ', user_id: '3', status: 'aprovado', productId: 1 });
    assert.equal(item.status, 'pendente');
    assert.equal(item.data[field], 'Informação parcial');
    assert.equal(item.productId, null);
    assert.equal(item.requester, undefined);
  }
  assert.equal(app.productService.getSummary().total, 0);
  assert.equal(app.service.list(customer).pagination.total, 8);
  assert.equal(app.service.list({ ...customer, id: '3' }).pagination.total, 0);
});

test('real HTTP authentication, CSRF and ownership protect pages, requests, photos and decisions', async t => {
  const app = await fixture(t);
  const headers = await app.login();
  const other = await app.login('3');
  const administrator = await app.login('1');
  for (const route of ['/solicitacoes-produtos', '/solicitacoes-produtos.html']) {
    assert.equal((await app.request(route)).status, 302);
    assert.equal((await app.request(route, { headers })).status, 200);
    assert.equal((await app.request(route, { headers: administrator })).status, 200);
  }
  assert.equal((await app.request('/api/product-requests')).status, 401);
  assert.equal((await app.request('/api/product-requests', json({ Cookie: headers.Cookie }, { nome: 'Teste' }))).status, 403);
  assert.equal((await app.request('/api/product-requests', json({ ...headers, Origin: 'https://other.test' }, { nome: 'Teste' }))).status, 403);
  const form = new FormData();
  form.set('image', new Blob([(await photo()).buffer], { type: 'image/png' }), 'produto.png');
  form.set('userId', '3');
  form.set('status', 'aprovado');
  const response = await app.request('/api/product-requests', { method: 'POST', headers, body: form });
  assert.equal(response.status, 201);
  const item = await response.json();
  assert.equal(item.status, 'pendente');
  const url = `/api/product-requests/${item.id}`;
  assert.equal((await app.request(url, { headers: other })).status, 404);
  assert.equal((await app.request(item.imageUrl, { headers: other })).status, 404);
  assert.equal((await app.request(item.imageUrl)).status, 401);
  const list = await (await app.request('/api/product-requests?userId=2', { headers: other })).json();
  assert.equal(list.pagination.total, 0);
  const own = await (await app.request('/api/product-requests?userId=3', { headers })).json();
  assert.equal(own.pagination.total, 1);
  assert.equal(own.items[0].requester, undefined);
  const adminItem = await (await app.request(url, { headers: administrator })).json();
  assert.deepEqual(adminItem.requester, { id: customer.id, name: customer.name });
  assert.equal(adminItem.image, undefined);
  const image = await app.request(item.imageUrl, { headers: administrator });
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/webp');
  assert.equal(image.headers.get('cache-control'), 'private, no-store');
  assert.equal((await sharp(Buffer.from(await image.arrayBuffer())).metadata()).format, 'webp');
  assert.equal((await app.request(item.imageUrl, { method: 'HEAD', headers })).status, 200);
  for (const action of ['approve', 'cancel']) {
    assert.equal((await app.request(`${url}/${action}`, json(headers, { product: { nome: 'Invasão' } }))).status, 403);
    assert.equal((await app.request(`${url}/${action}`, json({ Cookie: administrator.Cookie }, {}))).status, 403);
  }
  assert.equal((await app.request(url, { method: 'DELETE', headers })).status, 403);
  assert.equal((await app.request('/api/products', json(headers, { nome: 'Invasão' }))).status, 403);
  const approve = await app.request(`${url}/approve`, json(administrator, { product: { nome: 'Produto revisado' }, reviewNote: 'Disponível para suas artes.' }));
  assert.equal(approve.status, 200);
  assert.equal((await approve.json()).status, 'aprovado');
  const result = await (await app.request(url, { headers })).json();
  assert.equal(result.reviewNote, 'Disponível para suas artes.');
  assert.equal(result.reviewer, undefined);
  assert.equal((await app.request(`${url}/approve`, json(administrator, {}))).status, 409);
  assert.deepEqual(app.errors, []);
});

test('photo-only requests accept valid images and reject forged, oversized and empty uploads', async t => {
  const app = await fixture(t);
  for (const buffer of [Buffer.alloc(0), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), Buffer.from('not an image'), Buffer.alloc(10_000_001)]) {
    await assert.rejects(app.service.create(customer, {}, { buffer }), error => error.statusCode === 400);
  }
  const item = await app.service.create(customer, {}, await photo());
  assert.ok(item.imageUrl);
  assert.equal(Object.values(item.data).filter(Boolean).length, 0);
  await assert.rejects(app.service.approve(admin, item.id, {}), /nome do produto/);
  assert.equal(app.service.get(customer, item.id).status, 'pendente');
  await app.service.approve(admin, item.id, { product: { nome: 'Identificado pela foto' } });
  const approved = app.service.get(customer, item.id);
  const product = app.productService.getProduct(approved.productId);
  assert.equal(product.nome, 'Identificado pela foto');
  assert.match(product.imagem_arquivo, /^imagens\/solicitacao-/);
  assert.equal(product.possui_imagem_local, true);
  const files = await readdir(path.join(app.config.imagesDirectory, 'imagens'));
  assert.equal(files.length, 1);
  const rawImage = app.service.getImage(customer, item.id);
  const metadata = await sharp(Buffer.from(rawImage)).metadata();
  assert.equal(metadata.format, 'webp');
  assert.equal(metadata.exif, undefined);
});

test('approval reviews optional data, registers manufacturers and rejects existing EANs', async t => {
  const app = await fixture(t);
  const item = await app.service.create(customer, { nome: 'Rascunho', fabricante: 'Marca nova', ean: 'parcial', categoria_produtos: 'Higiene' });
  await assert.rejects(app.service.approve(admin, item.id, {}), /EAN/);
  assert.equal(app.productService.getSummary().total, 0);
  const approved = await app.service.approve(admin, item.id, { product: { nome: 'Nome completo', ean: '7891234567890', grupo: 'NÃO MEDICAMENTO' } });
  assert.equal(approved.status, 'aprovado');
  assert.equal(approved.reviewer.id, admin.id);
  const product = app.productService.getProduct(approved.productId);
  assert.equal(product.nome, 'Nome completo');
  assert.equal(approved.productName, 'Nome completo');
  assert.equal(product.fabricante, 'Marca nova');
  assert.equal(product.categoria_produtos, 'Higiene');
  assert.equal(product.status, 'ativo');
  assert.equal(approved.data.nome, 'Rascunho', 'retain what the customer actually sent');
  const duplicate = await app.service.create(customer, { nome: 'Duplicado', ean: product.ean });
  await assert.rejects(app.service.approve(admin, duplicate.id, {}), error => error.statusCode === 409);
  assert.equal(app.service.get(customer, duplicate.id).status, 'pendente');
  assert.equal(app.productService.getSummary().total, 1);
  assert.equal(app.productService.listManufacturers().length, 1);
});

test('cancel works for incomplete requests; terminal decisions cannot be changed or repeated', async t => {
  const app = await fixture(t);
  const item = await app.service.create(customer, { observacoes: 'Embalagem azul' });
  assert.throws(() => app.service.cancel(customer, item.id, {}), error => error.statusCode === 403);
  await assert.rejects(app.service.approve(customer, item.id, {}), error => error.statusCode === 403);
  const canceled = app.service.cancel(admin, item.id, { reviewNote: 'Este produto já existe no catálogo.' });
  assert.equal(canceled.status, 'cancelado');
  assert.equal(canceled.reviewNote, 'Este produto já existe no catálogo.');
  assert.equal(canceled.productId, null);
  assert.throws(() => app.service.cancel(admin, item.id, {}), error => error.statusCode === 409);
  await assert.rejects(app.service.approve(admin, item.id, { product: { nome: 'Produto' } }), error => error.statusCode === 409);
  assert.equal(app.productService.getSummary().total, 0);
});

test('concurrent approvals produce a single product and clean up the losing photo', async t => {
  const app = await fixture(t);
  const item = await app.service.create(customer, { nome: 'Concorrente' }, await photo());
  const results = await Promise.allSettled([app.service.approve(admin, item.id, {}), app.service.approve(admin, item.id, {})]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.find(result => result.status === 'rejected').reason.statusCode, 409);
  assert.equal(app.productService.getSummary().total, 1);
  assert.equal((await readdir(path.join(app.config.imagesDirectory, 'imagens'))).length, 1);
});

test('failed approval rolls back product, manufacturer, decision and staged image', async t => {
  const app = await fixture(t);
  const item = await app.service.create(customer, { nome: 'Falha simulada', fabricante: 'Marca da transação' }, await photo());
  app.database.exec(`CREATE TRIGGER fail_review BEFORE UPDATE ON product_requests WHEN NEW.status = 'aprovado'
    BEGIN SELECT RAISE(ABORT, 'simulated failure'); END`);
  await assert.rejects(app.service.approve(admin, item.id, {}), /simulated failure/);
  assert.equal(app.service.get(customer, item.id).status, 'pendente');
  assert.equal(app.productService.getSummary().total, 0);
  assert.equal(app.productService.listManufacturers().length, 0);
  assert.deepEqual(await readdir(path.join(app.config.imagesDirectory, 'imagens')), []);
  app.database.exec('DROP TRIGGER fail_review');
  assert.equal((await app.service.approve(admin, item.id, {})).status, 'aprovado');
});

test('list counts, status filters and pagination always apply the authenticated owner', async t => {
  const app = await fixture(t);
  const first = await app.service.create(customer, { nome: 'Primeiro' });
  app.service.cancel(admin, first.id, {});
  const second = await app.service.create(customer, { ean: '123' });
  await app.service.create({ ...customer, id: '3' }, { nome: 'Outra conta' });
  const list = app.service.list(customer, new URLSearchParams('pageSize=1&page=2&userId=3'));
  assert.deepEqual(list.counts, { pendente: 1, aprovado: 0, cancelado: 1 });
  assert.equal(list.items[0].id, first.id);
  assert.equal(list.pagination.totalPages, 2);
  assert.equal(app.service.list(customer, new URLSearchParams('status=pendente')).items[0].id, second.id);
  assert.equal(app.service.list(admin).pagination.total, 3);
  assert.equal(app.service.list(customer, new URLSearchParams('page=999')).pagination.page, 1);
  assert.throws(() => app.service.list(customer, new URLSearchParams('status=bad')), error => error.statusCode === 400);
});

test('requests, original data, photo and decisions survive schema initialization and reopening SQLite', async t => {
  const app = await fixture(t, { persistent: true });
  const item = await app.service.create(customer, { nome: '<Produto & teste>', observacoes: 'Dados originais' }, await photo());
  await app.service.approve(admin, item.id, {});
  const expected = app.service.get(admin, item.id);
  const reopened = new DatabaseSync(app.filename);
  try {
    initializeSchema(reopened);
    initializeSchema(reopened);
    const productService = createProductService({ database: reopened, imagesDirectory: app.config.imagesDirectory });
    const service = createProductRequestService({ database: reopened, productService, imagesDirectory: app.config.imagesDirectory });
    assert.deepEqual(service.get(admin, item.id), expected);
    assert.deepEqual(service.getImage(customer, item.id), app.service.getImage(customer, item.id));
    assert.equal(productService.getProduct(expected.productId).nome, '<Produto & teste>');
  } finally { reopened.close(); }
  app.productService.deleteProduct(expected.productId);
  assert.equal(app.service.get(customer, item.id).status, 'aprovado');
  assert.equal(app.service.get(customer, item.id).productId, null);
});

test('both roles discover requests and return to the page after login, including the form anchor', () => {
  for (const role of ['cliente', 'admin']) {
    assert.ok(getHeaderDestinations(role).some(item => item.href === '/solicitacoes-produtos'));
    for (const route of ['/solicitacoes-produtos', '/solicitacoes-produtos.html']) {
      assert.equal(getAppScreen(route), 'requests');
      assert.equal(loginDestination(`${route}#nova`, role, 'https://vidamix.test'), '/solicitacoes-produtos#nova');
    }
  }
});
