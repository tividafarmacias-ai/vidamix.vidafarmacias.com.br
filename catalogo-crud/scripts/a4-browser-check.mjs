import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import sharp from 'sharp';
import { createApplication } from '../src/app.mjs';
import { loadConfig } from '../src/config.mjs';
import { initializeSchema } from '../src/database/catalog-database.mjs';
import { adminAuthFixture } from './fixtures/auth.mjs';
import { checkPriceTags } from './precificador-browser-scenarios.mjs';
import { checkEditorLibraries } from './editor-library-browser-scenarios.mjs';

// Isolated SQLite and image copies. Never loads .env or changes the real catalogue.
const priceTags = process.argv.includes('--precificador');
const sidebars = process.argv.includes('--sidebars');
const output = path.resolve(sidebars ? 'tmp/editor-library-browser' : priceTags ? 'tmp/precificador-browser' : 'tmp/a4-browser');
await mkdir(output, { recursive: true });
const runDirectory = await mkdtemp(path.join(output, 'run-'));
const imagesDirectory = path.join(runDirectory, 'assets');
await mkdir(path.join(imagesDirectory, 'imagens'), { recursive: true });
const database = new DatabaseSync(':memory:');
initializeSchema(database);
let samples = [];
try {
  const manifest = JSON.parse(await readFile('../imagens-produtos/manifesto-imagens.json', 'utf8'));
  samples = manifest.produtos.filter(item => item.arquivo && existsSync(path.resolve('../imagens-produtos', item.arquivo))).slice(0, 24);
} catch { /* Synthetic images also allow this check in a clean checkout. */ }
for (let index = 1; index <= 24; index++) {
  const source = samples[index - 1];
  const bitmap = source ? sharp(path.resolve('../imagens-produtos', source.arquivo))
    : sharp({ create: { width: 100, height: 170, channels: 4, background: index % 2 ? '#084f98' : '#e82735' } });
  await bitmap.resize(380, 380, { fit: 'inside' }).webp().toFile(path.join(imagesDirectory, 'imagens', `${index}.webp`));
  database.prepare("INSERT INTO products (id,nome,subtitulo,status,imagem_arquivo,imagem_status,created_at,updated_at) VALUES (?,?,?,'ativo',?,'manual',?,?)")
    .run(index, source?.nome || `Produto ${index}`, index % 3 ? 'Embalagem com 30 unidades' : '', `imagens/${index}.webp`, new Date().toISOString(), new Date().toISOString());
}
if (priceTags) database.prepare("INSERT INTO products (id,nome,status,created_at,updated_at) VALUES (25,'Produto sem foto para precificador','ativo',?,?)")
  .run(new Date().toISOString(), new Date().toISOString());
const config = { ...loadConfig({ NODE_ENV: 'test' }), storageDirectory: runDirectory, imagesDirectory };
const faults = { images: false, products: false, backgrounds: false };
const serverErrors = [];
const handler = createApplication({ config, database, authService: adminAuthFixture(), logger: { error: error => serverErrors.push(error) } });
const server = createServer((request, response) => {
  const url = request.url.split('?')[0];
  if ((faults.products && url === '/api/products') || (faults.backgrounds && url === '/api/story-backgrounds')
    || (faults.images && url.startsWith('/assets/imagens/'))) {
    response.writeHead(503, { 'Content-Type': 'application/json' }); response.end('{"error":"Falha simulada"}'); return;
  }
  handler(request, response);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const profile = path.join(runDirectory, 'profile');
const browser = spawn(process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', '--disable-gpu', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
  `--user-data-dir=${profile}`, 'about:blank',
], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
let socket;
try {
  const endpoint = await new Promise((resolve, reject) => {
    let stderr = ''; const timer = setTimeout(() => reject(new Error('Browser startup timeout')), 20000);
    browser.once('error', error => { clearTimeout(timer); reject(error); });
    browser.stderr.on('data', chunk => { stderr += chunk; const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); } });
  });
  socket = new WebSocket(endpoint);
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
  let sequence = 0; const pending = new Map(); const errors = [];
  socket.addEventListener('message', ({ data }) => {
    const event = JSON.parse(data);
    if (event.id && pending.has(event.id)) {
      const entry = pending.get(event.id); pending.delete(event.id); clearTimeout(entry.timer);
      if (event.error) entry.reject(new Error(JSON.stringify(event.error))); else entry.resolve(event.result);
    } else if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails);
  });
  function send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timeout: ${method}`)); }, 30000);
      pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const cdp = (method, params) => send(method, params, sessionId);
  async function evaluate(expression) {
    const result = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }
  async function waitFor(expression) {
    const deadline = Date.now() + 25000;
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`Condition timed out: ${expression}\n${JSON.stringify(errors)}\n${await evaluate('document.body.innerText.slice(-3000)')}`);
  }
  await cdp('Page.enable'); await cdp('Runtime.enable');
  await cdp('Network.enable'); await cdp('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: output });
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: "localStorage.setItem('vidamix-theme','light');window.print=()=>{window.printCalled=true;window.dispatchEvent(new Event('beforeprint'));};" });
  async function viewport(width, height = 1000) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width <= 760 });
  }
  async function navigate(route) {
    await cdp('Page.navigate', { url: origin + route });
    await waitFor("document.readyState === 'complete' && document.documentElement.dataset.authState === 'authenticated'");
  }
  const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
  async function fill(selector, value) {
    await evaluate(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});input.value=${JSON.stringify(value)};input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  }
  async function screenshot(name) {
    const result = await cdp('Page.captureScreenshot', { format: 'png' });
    await writeFile(path.join(output, `${name}.png`), Buffer.from(result.data, 'base64'));
  }
  async function noOverflow(label) {
    const result = await evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})');
    assert.ok(result.scroll <= result.width + 1, `${label}: ${JSON.stringify(result)}`);
  }
  const ready = "!document.getElementById('a4-pdf').disabled";
  if (sidebars) {
    await checkEditorLibraries({ viewport, navigate, waitFor, evaluate, fill, screenshot, noOverflow, cdp });
  } else if (priceTags) {
    await checkPriceTags({ viewport, navigate, waitFor, evaluate, click, fill, screenshot, noOverflow,
      cdp, ready, database, output, faults });
  } else {
  await viewport(1440); await navigate('/artes/a4');
  await waitFor("document.querySelectorAll('.a4-product').length === 24");
  assert.equal(await evaluate("document.getElementById('a4-pdf').disabled"), true);
  for (let index = 0; index < 20; index++) await click('.a4-product[aria-pressed="false"]:not(:disabled)');
  await waitFor(ready);
  assert.equal(await evaluate("document.querySelectorAll('.a4-selected [data-product-id]').length || document.querySelectorAll('#a4-selected > [data-product-id]').length"), 20);
  assert.equal(await evaluate("document.querySelectorAll('.a4-product:disabled').length"), 4);
  await evaluate("document.querySelectorAll('#a4-selected [data-price-field]').forEach((input,index)=>{input.value=index%2?'1290':'1790';input.dispatchEvent(new Event('input',{bubbles:true}));})");
  await fill('#a4-footer', 'Ofertas válidas até a data informada na loja. Imagens ilustrativas.');
  await waitFor("document.querySelectorAll('.a4-background').length > 0");
  await click('.a4-background[aria-label*="Genéricos Promoção"]'); await waitFor(ready);
  for (const layout of ['vitrine', 'destaque', 'dupla', 'faixas']) {
    await click(`[data-layout="${layout}"]`); await waitFor(ready);
    const data = await evaluate("document.getElementById('a4-canvas').toDataURL('image/png').split(',')[1]");
    await writeFile(path.join(output, `page-${layout}.png`), Buffer.from(data, 'base64'));
  }
  for (let index = 0; index < 9; index++) await click('#a4-selected > li:last-child .a4-item-actions button:last-child');
  for (const layout of ['dupla', 'destaque']) {
    await click(`[data-layout="${layout}"]`); await waitFor(ready);
    const data = await evaluate("document.getElementById('a4-canvas').toDataURL('image/png').split(',')[1]");
    await writeFile(path.join(output, `page-${layout}-11.png`), Buffer.from(data, 'base64'));
  }
  for (let index = 0; index < 9; index++) await click('.a4-product[aria-pressed="false"]:not(:disabled)');
  await evaluate("document.querySelectorAll('#a4-selected [data-price-field]').forEach((input,index)=>{input.value=index%2?'1290':'1790';input.dispatchEvent(new Event('input',{bubbles:true}));})");
  await click('[data-layout="vitrine"]'); await waitFor(ready); await noOverflow('desktop'); await screenshot('desktop');
  assert.equal(await evaluate("document.querySelector('#a4-source-stories')"), null);
  await click('.a4-background[aria-label*="Genéricos Promoção"]'); await waitFor(ready);
  await fill('#a4-background-mode', 'soft'); await waitFor(ready);
  await click('#a4-pdf'); await waitFor("document.getElementById('a4-status').textContent.includes('Salva em Artes criadas')");
  const pdf = database.prepare("SELECT content FROM created_artworks WHERE content_type='application/pdf' ORDER BY id DESC LIMIT 1").get();
  assert.ok(pdf?.content.length > 10000); await writeFile(path.join(output, 'export.pdf'), pdf.content);
  assert.match(Buffer.from(pdf.content).toString('latin1'), /\/MediaBox \[0 0 595\.27559 841\.88976\]/);
  await click('#a4-png'); await waitFor("document.getElementById('a4-status').textContent.includes('Arquivo PNG pronto. Salva')");
  const png = database.prepare("SELECT content FROM created_artworks WHERE content_type='image/png' ORDER BY id DESC LIMIT 1").get();
  const meta = await sharp(png.content).metadata();
  assert.equal(meta.width, 2480); assert.equal(meta.height, 3508); assert.equal(meta.density, 300);
  await click('#a4-print'); await waitFor('window.printCalled === true');
  await waitFor(ready);
  await cdp('Emulation.setEmulatedMedia', { media: 'print' });
  const printPdf = await cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true });
  await writeFile(path.join(output, 'browser-print.pdf'), Buffer.from(printPdf.data, 'base64'));
  await cdp('Emulation.setEmulatedMedia', { media: '' });
  for (const width of [1024, 768, 390, 320]) { await viewport(width); await noOverflow(`${width}px`); }
  await viewport(390, 844); await screenshot('mobile');
  await evaluate("document.documentElement.dataset.theme='dark'"); await screenshot('mobile-dark');
  await navigate('/artes/a4'); await waitFor(ready);
  assert.equal(await evaluate("document.querySelectorAll('#a4-selected > [data-product-id]').length"), 20);
  assert.equal(await evaluate("document.getElementById('a4-background-mode').value"), 'soft');
  await click('#a4-selected [data-move="1"]'); await waitFor(ready);
  await click('#a4-selected .a4-item-actions button:last-child'); await waitFor(ready);
  assert.equal(await evaluate("document.querySelectorAll('#a4-selected > [data-product-id]').length"), 19);
  await navigate('/artes/a4?productId=1'); await waitFor(ready);
  assert.equal(await evaluate("document.querySelectorAll('#a4-selected > [data-product-id]').length"), 1);
  faults.images = true;
  await navigate('/artes/a4?productId=2');
  await waitFor("!document.getElementById('a4-retry-preview').hidden");
  assert.equal(await evaluate("document.getElementById('a4-pdf').disabled"), true);
  faults.images = false; await click('#a4-retry-preview'); await waitFor(ready);
  faults.products = true; await fill('#a4-search', 'consulta');
  await waitFor("document.getElementById('a4-load-more').textContent.includes('Tentar carregar')");
  faults.products = false; await fill('#a4-search', ''); await waitFor("document.querySelectorAll('.a4-product').length === 24");
  await navigate('/artes-criadas'); await waitFor("document.querySelectorAll('.artwork-card').length === 2");
  assert.equal(await evaluate("document.querySelectorAll('.artwork-preview-pdf').length"), 1);
  }
  assert.deepEqual(errors, []); assert.deepEqual(serverErrors, []);
  console.log(sidebars ? 'PASS: retractable libraries in all 5 formats, pointer/keyboard, exclusive panels, preserved selection/prices, desktop/mobile transitions, responsive layout and dark theme.'
    : priceTags ? 'PASS: 6 labels, text default, optional photos, products without images, Feed/Stories, PDF/PNG/history, one printed A4, draft, reorder/remove, errors/retry, desktop/mobile/dark.'
    : 'PASS: 4 layouts, 20 products, Feed/Stories reuse, prices, PDF/PNG/history, printing, draft, reorder/remove, errors/retry, desktop/mobile/dark.');
  console.log(`Visual checks: ${output}`);
  await send('Browser.close');
} finally {
  socket?.close(); browser.kill();
  await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
  database.close();
}
