import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { requestFixture, customer } from './fixtures/product-requests.mjs';

const output = path.resolve('tmp/product-requests-browser');
await mkdir(output, { recursive: true });
const profile = await mkdtemp(path.join(output, 'profile-'));
const app = await requestFixture();
const photoPath = path.join(output, 'foto.png');
await sharp({ create: { width: 80, height: 160, channels: 4, background: '#084f98' } }).png().toFile(photoPath);
await app.service.create(customer, { observacoes: 'Só conheço a embalagem azul' });
const browser = spawn(process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', '--disable-gpu', '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
  `--user-data-dir=${profile}`, 'about:blank',
], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
let socket;
try {
  const url = await new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(() => reject(new Error('Browser startup timeout')), 20000);
    browser.once('error', error => { clearTimeout(timer); reject(error); });
    browser.stderr.on('data', chunk => {
      stderr += chunk;
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
  socket = new WebSocket(url);
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
  let sequence = 0;
  const pending = new Map();
  const errors = [];
  socket.addEventListener('message', ({ data }) => {
    const event = JSON.parse(data);
    if (event.id && pending.has(event.id)) {
      const entry = pending.get(event.id);
      pending.delete(event.id);
      clearTimeout(entry.timer);
      if (event.error) entry.reject(new Error(JSON.stringify(event.error)));
      else entry.resolve(event.result);
    } else if (event.method === 'Runtime.exceptionThrown') errors.push(event.params.exceptionDetails);
  });
  function send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timeout: ${method}`)); }, 20000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const cdp = (method, params) => send(method, params, sessionId);
  const evaluate = async expression => {
    const result = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  async function waitFor(expression) {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 75));
    }
    throw new Error(`Condition timed out: ${expression}`);
  }
  await cdp('Page.enable');
  await cdp('Runtime.enable');
  const tour = await readFile('public/js/features/tour/steps.js', 'utf8');
  const version = Number(tour.match(/TOUR_VERSION = (\d+)/)[1]);
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('vidamix-theme','light');localStorage.setItem('vidamix:tour', JSON.stringify({version:${version},dismissed:true,pages:{}}));` });
  async function login(id) {
    const headers = await app.login(id);
    const [name, value] = headers.Cookie.split('=');
    await cdp('Network.clearBrowserCookies');
    await cdp('Network.setCookie', { name, value, url: app.origin, httpOnly: true, sameSite: 'Lax' });
  }
  async function navigate(route) {
    await cdp('Page.navigate', { url: app.origin + route });
    await waitFor(`location.pathname === ${JSON.stringify(route.split('#')[0])} && document.readyState === 'complete' && document.documentElement.dataset.authState === 'authenticated' && !!document.querySelector('.site-header[data-initialized]')`);
    await evaluate('document.fonts.ready.then(() => true)');
  }
  const click = id => evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
  const fill = (id, value) => evaluate(`document.getElementById(${JSON.stringify(id)}).value = ${JSON.stringify(value)}`);
  async function viewport(width, height = 900) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width <= 900 });
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  }
  async function screenshot(name) {
    const shot = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    await writeFile(path.join(output, `${name}.png`), Buffer.from(shot.data, 'base64'));
  }
  async function noOverflow(label) {
    const layout = await evaluate(`({width:innerWidth,body:document.documentElement.scrollWidth,header:document.querySelector('.site-header').scrollWidth,dialog:document.querySelector('#request-dialog[open]')?.scrollWidth || 0})`);
    assert.ok(layout.body <= layout.width + 1 && layout.header <= layout.width + 1 && layout.dialog <= layout.width + 1, `${label}: ${JSON.stringify(layout)}`);
  }

  await login('2');
  await viewport(1440);
  await navigate('/catalogo');
  assert.equal(await evaluate(`!!document.querySelector('.catalogue-request-callout a[href="/solicitacoes-produtos#nova"]')`), true);
  await noOverflow('customer catalogue desktop');
  await viewport(320, 844);
  await noOverflow('customer catalogue mobile');
  await viewport(1440);
  await navigate('/solicitacoes-produtos#nova');
  await waitFor(`document.querySelectorAll('.request-card').length === 1`);
  assert.equal(await evaluate(`document.querySelectorAll('#request-form [required]').length`), 0);
  await click('send-request');
  assert.match(await evaluate(`document.querySelector('#request-form-error').textContent`), /ao menos um/);
  await fill('request-observacoes', '<img src=x onerror="alert(1)"> Produto com embalagem vermelha');
  await screenshot('cliente-formulario-desktop');
  await click('send-request');
  await waitFor(`document.querySelectorAll('.request-card').length === 2 && !document.querySelector('#new-request').disabled`);
  assert.match(await evaluate(`document.querySelector('#requests-feedback').textContent`), /enviada/);
  assert.equal(await evaluate(`document.querySelector('#requests-list img[onerror]')`), null);
  await click('new-request');
  const { root } = await cdp('DOM.getDocument');
  const { nodeId } = await cdp('DOM.querySelector', { nodeId: root.nodeId, selector: '#request-image' });
  await cdp('DOM.setFileInputFiles', { nodeId, files: [photoPath] });
  await waitFor(`!document.querySelector('#request-image-preview').hidden`);
  await click('send-request');
  await waitFor(`document.querySelectorAll('.request-card').length === 3 && !document.querySelector('#new-request').disabled`);
  assert.equal(app.service.list(customer).pagination.total, 3);

  for (const width of [1440, 1280, 1101, 900, 390, 320]) {
    await viewport(width, width <= 900 ? 844 : 900);
    await noOverflow(`customer requests ${width}`);
    if (width === 390) {
      await click('new-request');
      await screenshot('cliente-formulario-mobile');
      await click('hide-request-form');
    }
  }
  await viewport(390, 844);
  await evaluate(`document.querySelector('.request-card button').click()`);
  await waitFor(`!!document.querySelector('.request-detail-image')`);
  assert.equal(await evaluate(`document.querySelector('#request-review').hidden`), true);
  await noOverflow('customer mobile detail');
  await click('close-request-dialog');

  await login('1');
  await viewport(1440);
  await navigate('/solicitacoes-produtos');
  await waitFor(`document.querySelectorAll('.request-card').length === 3`);
  assert.equal(await evaluate(`document.querySelector('#requests-filter').value`), 'pendente');
  await noOverflow('admin requests desktop');
  await screenshot('administrador-lista');
  await evaluate(`document.querySelector('.request-card button').click()`);
  await waitFor(`!document.querySelector('#request-review').hidden`);
  await click('approve-request');
  assert.equal(app.productService.getSummary().total, 0, 'missing name blocks approval');
  await fill('review-nome', 'Produto cadastrado pela foto');
  await fill('review-fabricante', 'Fabricante novo');
  await fill('review-note', 'Produto disponível no catálogo.');
  await screenshot('administrador-revisao');
  await click('approve-request');
  await waitFor(`!document.querySelector('#request-dialog').open && document.querySelectorAll('.request-card').length === 2`);
  assert.equal(app.productService.getSummary().total, 1);
  await viewport(390, 844);
  await evaluate(`document.querySelector('.request-card button').click()`);
  await waitFor(`!document.querySelector('#request-review').hidden`);
  await noOverflow('admin mobile review');
  await evaluate(`document.querySelector('#cancel-confirmation').open = true`);
  await fill('review-note', 'Envie uma foto em uma nova solicitação.');
  await screenshot('administrador-revisao-mobile');
  await click('cancel-request');
  await waitFor(`!document.querySelector('#request-dialog').open && document.querySelectorAll('.request-card').length === 1`);
  assert.equal(app.productService.getSummary().total, 1, 'cancel does not register another product');

  await evaluate(`document.querySelector('#requests-filter').value = ''; document.querySelector('#requests-filter').dispatchEvent(new Event('change'))`);
  await waitFor(`document.querySelectorAll('.request-card').length === 3`);
  assert.equal(await evaluate(`document.querySelector('.request-card h3').textContent`), 'Produto cadastrado pela foto');
  await evaluate(`document.documentElement.dataset.theme = 'dark'`);
  await screenshot('administrador-mobile-escuro');
  const colors = await evaluate(`({foreground:getComputedStyle(document.querySelector('#new-request')).color, background:getComputedStyle(document.querySelector('#new-request')).backgroundColor})`);
  assert.notEqual(colors.foreground, colors.background);
  for (const width of [1440, 1280, 1101, 390, 320]) { await viewport(width); await noOverflow(`admin requests ${width}`); }

  await login('2');
  await navigate('/solicitacoes-produtos');
  await waitFor(`document.querySelectorAll('.request-card').length === 3`);
  assert.equal(await evaluate(`document.querySelectorAll('.request-badge[data-status="aprovado"]').length`), 1);
  assert.equal(await evaluate(`document.querySelectorAll('.request-badge[data-status="cancelado"]').length`), 1);
  await evaluate(`document.querySelector('.request-card button').click()`);
  await waitFor(`!!document.querySelector('.request-review-note')`);
  assert.match(await evaluate(`document.querySelector('.request-review-note').textContent`), /disponível/);
  await click('close-request-dialog');
  app.faults.listUnavailable = true;
  await click('requests-refresh');
  await waitFor(`document.querySelector('#requests-status').classList.contains('request-error')`);
  app.faults.listUnavailable = false;
  await click('requests-refresh');
  await waitFor(`document.querySelectorAll('.request-card').length === 3`);
  assert.deepEqual(errors, []);
  assert.deepEqual(app.errors, []);
  console.log('PASS: request form, optional photo, customer privacy, approval, cancellation, status history, responsive layouts and dark theme.');
  await send('Browser.close');
} finally {
  socket?.close();
  browser.kill();
  await app.close();
}
