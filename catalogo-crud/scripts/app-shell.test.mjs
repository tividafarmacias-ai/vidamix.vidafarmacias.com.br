import assert from 'node:assert/strict';
import test from 'node:test';
import { getAppScreen, hasSoftwareKeyboard, initAppShell, initNavigationFeedback } from '../public/js/app-shell.js';

class EventHost {
  listeners = new Map();
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }
  emit(type, event) { for (const listener of this.listeners.get(type) || []) listener(event); }
}

function element() {
  const classes = new Set();
  const properties = new Map();
  const attributes = new Map();
  return Object.assign(new EventHost(), {
    children: [], dataset: {},
    classList: {
      add(name) { classes.add(name); },
      contains(name) { return classes.has(name); },
      toggle(name, force) { if (force) classes.add(name); else classes.delete(name); },
    },
    style: {
      setProperty(name, value) { properties.set(name, value); },
      getPropertyValue(name) { return properties.get(name); },
    },
    setAttribute(name, value) { attributes.set(name, value); },
    getAttribute(name) { return attributes.get(name); },
    append(...children) { this.children.push(...children); },
    prepend(...children) { this.children.unshift(...children); },
    matches() { return false; },
    contains(node) { return node === this || this.children.some((child) => child.contains?.(node)); },
    focus() {},
  });
}

function descendants(node) {
  return node.children.flatMap(child => [child, ...descendants(child)]);
}

function fixture({ pathname = '/catalogo', iosStandalone = false, visualViewport = true, withHeader = false, desktop = false, session = { user: { id: 1, name: 'Usuário', role: 'admin' } } } = {}) {
  const win = new EventHost();
  const doc = new EventHost();
  const viewport = visualViewport ? Object.assign(new EventHost(), { height: 844, offsetTop: 0, scale: 1 }) : null;
  const standalone = Object.assign(new EventHost(), { matches: false });
  const mobile = Object.assign(new EventHost(), { matches: !desktop });
  const header = element();
  if (['stories', 'feed', 'indoor', 'a4', 'precificador'].includes(getAppScreen(pathname))) header.classList.add('site-header-editor');
  const inner = element();
  const brand = element();
  header.append(inner);
  inner.append(brand);
  header.querySelector = (selector) => selector === '.site-header-inner' ? inner : selector === '.site-brand' ? brand : null;
  Object.assign(win, {
    innerHeight: 844, innerWidth: 390, visualViewport: viewport,
    location: { pathname }, navigator: { standalone: iosStandalone },
    matchMedia: (query) => query.includes('display-mode') ? standalone : mobile,
    requestAnimationFrame: (callback) => callback(),
    clearTimeout() {},
  });
  Object.assign(doc, {
    documentElement: Object.assign(element(), { clientHeight: 844, clientWidth: 390 }),
    body: element(), createElement: element, querySelector: (selector) => withHeader && selector === '[data-app-header]' ? header : null,
  });
  if (pathname === '/offline.html') doc.body.classList.add('offline-page');
  doc.activeElement = doc.body;
  const input = Object.assign(element(), { matches: () => true });
  const ready = initAppShell(win, doc, { session });
  const focus = () => { doc.activeElement = input; doc.emit('focusin'); };
  const blur = () => { doc.activeElement = doc.body; doc.emit('focusout'); };
  const keyboardOpen = () => doc.documentElement.classList.contains('app-keyboard-open');
  return { win, doc, viewport, standalone, mobile, input, header, inner, brand, ready, focus, blur, keyboardOpen };
}

test('iOS viewport panning keeps the keyboard state until input loses focus', () => {
  const f = fixture();
  f.focus();
  f.viewport.height = 470;
  f.viewport.offsetTop = 260;
  f.viewport.emit('resize');
  assert.equal(f.keyboardOpen(), true);
  assert.equal(f.doc.documentElement.style.getPropertyValue('--app-viewport-top'), '260px');
  f.viewport.offsetTop = 300;
  f.viewport.emit('scroll');
  assert.equal(f.keyboardOpen(), true);
  f.blur();
  assert.equal(f.keyboardOpen(), false);
});

test('Android resize retains the height before editing, with or without VisualViewport', () => {
  for (const visualViewport of [true, false]) {
    const f = fixture({ visualViewport });
    f.focus();
    f.win.innerHeight = f.doc.documentElement.clientHeight = 470;
    if (f.viewport) f.viewport.height = 470;
    f.win.emit('resize');
    assert.equal(f.keyboardOpen(), true);
    f.win.innerHeight = f.doc.documentElement.clientHeight = 844;
    if (f.viewport) f.viewport.height = 844;
    f.win.emit('resize');
    assert.equal(f.keyboardOpen(), false, 'closing the keyboard works even with input still focused');
  }
});

test('rotation resets the height baseline, then portrait keyboard detection still works', () => {
  const f = fixture();
  f.focus();
  f.win.innerWidth = 844;
  f.win.innerHeight = f.doc.documentElement.clientHeight = f.viewport.height = 390;
  f.win.emit('orientationchange');
  assert.equal(f.keyboardOpen(), false, 'a shorter landscape screen is not a keyboard');
  f.win.innerWidth = 390;
  f.win.innerHeight = f.doc.documentElement.clientHeight = f.viewport.height = 844;
  f.win.emit('resize');
  assert.equal(f.keyboardOpen(), false);
  f.viewport.height = 470;
  f.viewport.emit('resize');
  assert.equal(f.keyboardOpen(), true);
});

test('pinch zoom, readonly controls and desktop resizing do not hide navigation', () => {
  const f = fixture();
  f.focus();
  f.viewport.height = 400;
  for (const scale of [1.5, 0.8]) {
    f.viewport.scale = scale;
    f.viewport.emit('resize');
    assert.equal(f.keyboardOpen(), false);
  }
  f.viewport.scale = 1;
  f.input.readOnly = true;
  f.viewport.emit('resize');
  assert.equal(f.keyboardOpen(), false);
  f.input.readOnly = false;
  f.mobile.matches = false;
  f.mobile.emit('change');
  assert.equal(f.keyboardOpen(), false);
  assert.equal(hasSoftwareKeyboard({ editable: false, layoutHeight: 844, visibleHeight: 400 }), false);
});

test('browsing navigation resolves route aliases, while editors keep their own navigation', async () => {
  const expected = new Map([
    ['/', 'home'], ['/index.html', 'home'], ['/catalogo/', 'catalogue'], ['/catalogo.html', 'catalogue'],
    ['/campanha', 'campanha'], ['/campanha.html', 'campanha'], ['/backgrounds/', 'backgrounds'], ['/backgrounds.html', 'backgrounds'],
    ['/artes/stories', 'stories'], ['/stories.html', 'stories'], ['/artes/feed/', 'feed'], ['/feed.html', 'feed'],
    ['/artes/indoor-h', 'indoor'], ['/indoor-h.html', 'indoor'], ['/missing', null],
  ]);
  for (const [path, screen] of expected) assert.equal(getAppScreen(path), screen);
  const catalogue = fixture();
  await catalogue.ready;
  const nav = catalogue.doc.body.children[0];
  assert.deepEqual(nav.children.map(link => link.href), ['/artes/stories', '/artes/feed', '/artes/a4', '/artes/precificador']);
  assert.equal(nav.children.filter((link) => link.getAttribute('aria-current') === 'page').length, 0);
  for (const pathname of ['/artes/stories', '/artes/feed', '/artes/indoor-h']) {
    const editor = fixture({ pathname });
    await editor.ready;
    assert.equal(editor.doc.body.children.length, 0);
    assert.equal(editor.doc.body.classList.contains('has-app-tabbar'), false);
  }
});

test('customer navigation waits for the session, includes TV Indoor and omits administrative destinations', async () => {
  let resolveSession;
  const session = new Promise((resolve) => { resolveSession = resolve; });
  const f = fixture({ withHeader: true, session });
  assert.equal(f.inner.children.length, 1, 'no private navigation while access is unknown');
  assert.equal(f.doc.body.children.length, 0);
  resolveSession({ user: { id: 9, name: '<Conta cliente>', role: 'cliente' } });
  await f.ready;
  const nav = f.inner.children.find(({ className }) => className === 'site-nav');
  const links = descendants(nav).filter(({ href }) => href);
  assert.deepEqual(links.map(({ href }) => href), ['/artes/stories', '/artes/feed', '/artes/indoor-h', '/artes/a4', '/artes/precificador']);
  const account = f.inner.children.find(({ className }) => className === 'site-account-menu');
  assert.deepEqual(descendants(account).filter(({ href }) => href).map(({ href }) => href), ['/', '/catalogo', '/campanha/ofertas', '/artes-criadas', '/solicitacoes-produtos']);
  assert.equal(descendants(account).find(({ className }) => className === 'site-account-name').textContent, '<Conta cliente>');
  assert.equal(descendants(account).find(({ className }) => className === 'site-account-role').textContent, 'Cliente');
  assert.equal(descendants(account).find(({ className }) => className === 'site-logout').children.at(-1).textContent, 'Sair');
  assert.equal(f.brand.href, '/');
  assert.equal(nav.hidden, true, 'mobile menu starts collapsed');
  const toggle = f.inner.children.find(({ className }) => className === 'site-menu-toggle');
  toggle.emit('click');
  assert.equal(nav.hidden, false);
  f.doc.emit('keydown', { key: 'Escape' });
  assert.equal(nav.hidden, true);
  const tabs = f.doc.body.children.find(({ className }) => className === 'app-tabbar');
  assert.equal(tabs.children.length, 5);
  assert.deepEqual(tabs.children.map(({ href }) => href), links.map(({ href }) => href));
});

test('failed sessions and offline screens show only the login destination', async () => {
  for (const pathname of ['/catalogo', '/offline.html']) {
    const f = fixture({ pathname, withHeader: true, session: null });
    await f.ready;
    const account = f.inner.children.find(({ className }) => className === 'site-account-menu');
    assert.deepEqual(descendants(account).filter(({ href }) => href).map(({ href }) => href), ['/login']);
    assert.equal(f.doc.body.classList.contains('has-app-tabbar'), false);
    assert.equal(f.brand.href, '/login');
    const error = f.doc.body.children.find(({ className }) => className === 'app-session-error');
    assert.equal(Boolean(error), pathname !== '/offline.html');
  }
});

test('editors keep format navigation and account actions in separate working disclosures', async () => {
  for (const pathname of ['/artes/stories', '/artes/feed', '/artes/indoor-h', '/artes/a4', '/artes/precificador', '/stories.html', '/feed.html', '/indoor-h.html', '/a4.html', '/precificador.html']) {
    const f = fixture({ pathname, withHeader: true, desktop: true });
    await f.ready;
    const nav = f.inner.children.find(({ className }) => className === 'site-nav');
    const toggle = f.inner.children.find(({ className }) => className === 'site-menu-toggle');
    assert.equal(nav.hidden, true, pathname);
    assert.equal(f.header.classList.contains('site-header-compact'), true);
    const account = f.inner.children.find(({ className }) => className === 'site-account-menu');
    const accountToggle = account.children.find(({ className }) => className === 'site-account-toggle');
    const dropdown = account.children.find(({ className }) => className === 'site-account-dropdown');
    const exit = descendants(account).find(({ className }) => className === 'site-logout');
    assert.ok(exit);
    assert.equal(dropdown.hidden, true);
    assert.equal(f.inner.children.some(({ className }) => className === 'app-screen-name'), false);
    toggle.emit('click');
    assert.equal(nav.hidden, false);
    assert.equal(toggle.getAttribute('aria-expanded'), 'true');
    accountToggle.emit('click');
    assert.equal(nav.hidden, true, 'account menu closes the compact format navigation');
    assert.equal(dropdown.hidden, false);
    f.doc.emit('click', { target: exit });
    assert.equal(dropdown.hidden, false, 'menu buttons remain available without hiding their feedback');
    f.doc.emit('keydown', { key: 'Escape' });
    assert.equal(dropdown.hidden, true);
    assert.equal(nav.hidden, true);
    accountToggle.emit('click');
    f.doc.emit('focusin', { target: f.brand });
    assert.equal(dropdown.hidden, true, 'tabbing outside closes the account dropdown');
    accountToggle.emit('click');
    f.doc.emit('click', { target: f.brand });
    assert.equal(dropdown.hidden, true, 'clicking outside closes the account dropdown');
    toggle.emit('click');
    f.doc.emit('click', { target: f.brand });
    assert.equal(nav.hidden, true, 'other header controls close the menu');
    f.mobile.matches = true;
    f.mobile.emit('change');
    toggle.emit('click');
    assert.equal(nav.hidden, false);
    f.mobile.matches = false;
    f.mobile.emit('change');
    assert.equal(nav.hidden, true, 'returning to desktop keeps editor navigation collapsed');
    toggle.emit('click');
    f.win.emit('pageshow');
    assert.equal(nav.hidden, true);
  }
  const browse = fixture({ withHeader: true, desktop: true });
  await browse.ready;
  assert.equal(browse.inner.children.find(({ className }) => className === 'site-nav').hidden, false);
});

test('standalone detection supports both installed iOS and display-mode changes', () => {
  const ios = fixture({ iosStandalone: true });
  assert.equal(ios.doc.documentElement.classList.contains('is-standalone'), true);
  const browser = fixture();
  assert.equal(browser.doc.documentElement.classList.contains('is-standalone'), false);
  browser.standalone.matches = true;
  browser.standalone.emit('change');
  assert.equal(browser.doc.documentElement.classList.contains('is-standalone'), true);
});

test('navigation feedback handles links, cancellation, new tabs, back/forward and recovery timeout', async () => {
  const win = new EventHost();
  const doc = new EventHost();
  const timers = new Map();
  Object.assign(win, {
    location: new URL('https://vidamix.test/catalogo'),
    setTimeout: (callback) => { timers.set(1, callback); return 1; },
    clearTimeout: (id) => timers.delete(id),
  });
  Object.assign(doc, { body: element(), createElement: element, readyState: 'complete' });
  initNavigationFeedback(win, doc);
  const click = async (href, overrides = {}, linkOverrides = {}) => {
    const link = { href, target: '', hasAttribute: () => false, ...linkOverrides };
    doc.emit('click', { button: 0, target: { closest: () => link }, ...overrides });
    await Promise.resolve();
  };
  for (const href of ['#products', '/catalogo', 'https://external.test/', '/assets/imagens/a.png']) await click(href);
  await click('/artes/stories', { ctrlKey: true });
  await click('/artes/stories', { defaultPrevented: true });
  await click('/artes/stories', {}, { target: '_blank' });
  await click('/artes/stories', {}, { hasAttribute: () => true });
  assert.equal(doc.body.children.length, 0);
  await click('/artes/stories?productId=42');
  const indicator = doc.body.children[0];
  assert.equal(indicator.hidden, false);
  assert.equal(indicator.getAttribute('role'), 'status');
  win.emit('pageshow');
  assert.equal(indicator.hidden, true);
  await click('/artes/feed');
  timers.get(1)();
  assert.equal(indicator.hidden, true);
  assert.equal(doc.body.children.length, 1);
  await click('/');
  win.emit('pagehide');
  assert.equal(indicator.hidden, true);
});
