import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';

const [markup, script] = await Promise.all([
  readFile(new URL('../public/catalogo.html', import.meta.url), 'utf8'),
  readFile(new URL('../public/app.js', import.meta.url), 'utf8'),
]);

class Element {
  constructor() {
    this.children = [];
    this.dataset = {};
    this.textContent = '';
    this.value = '';
    this.hidden = false;
    this.disabled = false;
    this.listeners = new Map();
    const classes = new Set();
    this.classList = {
      toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name),
      contains: (name) => classes.has(name),
    };
  }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this[name] = value; }
  addEventListener(name, callback) { this.listeners.set(name, callback); }
  get options() { return this.children; }
  focus() { this.focused = true; }
  showModal() { this.open = true; }
  close() { this.open = false; }
  setCustomValidity(message) { this.validationMessage = message; }
  reportValidity() { return !this.validationMessage; }
}

async function openCatalogue({ productsError = () => null, categoriesError = null, onRequest = () => {}, empty = false, role = 'admin' } = {}) {
  // Resolve selectors against the real page: removed elements must return null.
  const elements = new Map([...markup.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)].map(([tag, id]) => {
    const element = new Element();
    element.hidden = /\bhidden(?:\s|[=>])/.test(tag);
    element.disabled = /\bdisabled(?:\s|[=>])/.test(tag);
    return [id, element];
  }));
  const fields = new Map([...markup.matchAll(/<(input|select|textarea)\b[^>]*\bname="([^"]+)"[^>]*>/g)].map(([tag, type, name]) => {
    const field = new Element();
    field.type = tag.match(/type="([^"]+)"/)?.[1] || type;
    if (type === 'select') {
      const options = markup.match(new RegExp(`<select[^>]*name="${name}"[^>]*>([\\s\\S]*?)</select>`))?.[1] || '';
      field.children = [...options.matchAll(/<option value="([^"]*)"/g)].map(([, value]) => ({ value }));
    }
    field.matches = () => type === 'select' || /\btype="(?:checkbox|file)"/.test(tag);
    return [name, field];
  }));
  elements.get('product-form').elements = { namedItem: (name) => fields.get(name) || null };
  elements.get('product-form').querySelectorAll = () => [...fields.values()];
  elements.get('product-form').querySelector = () => ({ open: false });
  elements.get('product-form').reset = () => { for (const field of fields.values()) { field.value = ''; field.checked = false; } };
  elements.get('image-upload').files = [];
  const requests = [];
  const mutations = [];
  const context = vm.createContext({
    Intl, URL, URLSearchParams, FormData,
    window: { matchMedia: () => ({ matches: false }) },
    document: {
      querySelector: (selector) => elements.get(selector.slice(1)) || null,
      createElement: () => new Element(),
      createDocumentFragment: () => new Element(),
    },
    Image: Element,
    Option: class extends Element {
      constructor(text, value) { super(); this.textContent = text; this.value = value; }
    },
    setTimeout: () => 1,
    clearTimeout() {},
    sessionReady: Promise.resolve(role ? { user: { id: 1, name: 'Usuário', role } } : null),
    authFetch: async (url, options = {}) => {
      requests.push(url);
      onRequest(url, { elements, fields });
      let data;
      let status = 200;
      if (options.method === 'POST' || options.method === 'PUT') {
        const body = JSON.parse(options.body);
        mutations.push({ url, body, method: options.method });
        data = { ...body, id: 10 };
      }
      else if (url === '/api/summary') data = { total: 2, ativos: 2, com_imagem: 2 };
      else if (url === '/api/categories') {
        status = categoriesError ? 503 : 200;
        data = categoriesError ? { error: categoriesError } : { items: [{ nome: 'Higiene', total: 2 }] };
      }
      else if (url === '/api/manufacturers') data = { items: [{ id: 1, nome: 'Vini Lady' }] };
      else if (url === '/api/product-groups') data = { items: [{ nome: 'TARJADO', imagem_local_url: '/assets/imagens/tarjado.png' }, { nome: 'GENÉRICO', imagem_local_url: '/assets/imagens/generico.png' }] };
      else if (url === '/api/products/1') data = { id: 1, nome: 'Produto de exemplo', fabricante: 'Vini Lady', grupo: 'TARJADO', status: 'ativo' };
      else if (url.startsWith('/api/products?')) {
        const error = productsError();
        status = error ? 503 : 200;
        data = error ? { error } : {
          items: empty ? [] : [{ id: 1, nome: 'Produto de exemplo', status: 'ativo', possui_imagem_local: true, imagem_local_url: '/assets/imagens/exemplo.png' }],
          pagination: { page: 1, pageSize: 48, total: empty ? 0 : 49, totalPages: empty ? 1 : 2 },
        };
      } else throw new Error(`Requisição inesperada: ${url}`);
      return { status, ok: status < 400, json: async () => data };
    },
  });
  await vm.runInContext(script.replace(/^import .*?;\s*/m, ''), context, { filename: 'app.js' });
  return { elements, fields, requests, mutations, context };
}

test('opening the real catalogue page loads products without referencing removed summary counters', async () => {
  const { elements, requests } = await openCatalogue();
  assert.equal(elements.has('summary-total'), false);
  assert.equal(elements.get('toast').hidden, true);
  assert.equal(requests.includes('/api/summary'), false);
  assert.equal(elements.get('product-grid').hidden, false);
  assert.equal(elements.get('product-grid').children.length, 1);
  assert.equal(elements.get('page-indicator').textContent, '1 / 2');
  assert.equal(elements.get('previous-page-button').disabled, true);
  assert.equal(elements.get('next-page-button').disabled, false);
  assert.equal(elements.get('category-filter').children.length, 2);
});

test('a catalogue API failure keeps its original error message and allows the list to recover', async () => {
  let failure = 'Serviço temporariamente indisponível.';
  const { elements, context } = await openCatalogue({ productsError: () => failure });
  assert.equal(elements.has('empty-state'), false);
  assert.equal(elements.get('toast').textContent, failure);
  assert.equal(elements.get('toast').classList.contains('error'), true);
  assert.equal(elements.get('results-title').textContent, 'Tente novamente');
  assert.equal(elements.get('product-grid').hidden, true);
  failure = null;
  await context.loadProducts();
  assert.equal(elements.get('product-grid').hidden, false);
  assert.equal(elements.get('product-grid').children.length, 1);
  assert.equal(elements.get('results-title').textContent, '49 produtos');
});

test('an empty catalogue updates pagination without showing an error toast', async () => {
  const { elements } = await openCatalogue({ empty: true });
  assert.equal(elements.get('toast').hidden, true);
  assert.equal(elements.get('results-kicker').textContent, 'Nenhum resultado');
  assert.equal(elements.get('product-grid').hidden, true);
  assert.equal(elements.get('next-page-button').disabled, true);
});

test('customer catalogue keeps fields read-only and rejects every mutation handler', async () => {
  const { elements, fields, requests, context } = await openCatalogue({ role: 'cliente' });
  assert.equal(elements.get('new-product-button').disabled, true);
  assert.equal(elements.get('save-product-button').disabled, true);
  assert.equal(elements.get('delete-product-button').disabled, true);
  assert.equal(elements.get('image-upload').disabled, true);
  assert.equal(elements.get('new-product-button').hidden, true);
  assert.equal(elements.get('save-product-button').hidden, true);
  assert.equal(fields.get('nome').readOnly, true);
  assert.equal(fields.get('status').disabled, true);
  assert.equal(fields.get('produto_destaque').disabled, true);
  assert.equal(elements.get('cancel-dialog-button').textContent, 'Fechar');
  assert.equal(elements.get('product-grid').children.length, 1);
  assert.equal(requests.includes('/api/manufacturers'), false);
  assert.equal(requests.includes('/api/product-groups'), false);
  await context.openProduct(1);
  assert.equal(elements.get('dialog-title').textContent, 'Detalhes do produto');
  assert.equal(fields.get('nome').value, 'Produto de exemplo');
  assert.equal(fields.get('fabricante').value, 'Vini Lady');
  assert.equal(elements.get('delete-product-button').hidden, true);
  assert.equal(elements.get('image-caption').textContent, 'Este produto ainda não possui imagem disponível.');
  const count = requests.length;
  await context.saveProduct({ preventDefault() {} });
  await context.deleteCurrentProduct();
  await assert.rejects(context.uploadProductImage(1, {}), /apenas consulta/);
  context.openDialog();
  for (const id of ['manage-manufacturers', 'manage-group-images']) {
    assert.equal(elements.get(id).disabled, true);
    await elements.get(id).listeners.get('click')();
  }
  for (const id of ['manufacturer-form', 'group-images-form']) {
    await elements.get(id).listeners.get('submit')({ preventDefault() {} });
  }
  assert.equal(requests.length, count);
});

test('customer permissions apply before requests and survive a category loading failure', async () => {
  const snapshots = [];
  const { elements, fields, context } = await openCatalogue({
    role: 'cliente', categoriesError: 'Categorias indisponíveis.',
    onRequest: (url, { fields }) => snapshots.push({ url, readOnly: fields.get('nome').readOnly, disabled: fields.get('status').disabled }),
  });
  assert.ok(snapshots.length > 0);
  assert.ok(snapshots.every(({ readOnly, disabled }) => readOnly && disabled));
  assert.equal(elements.get('toast').textContent, 'Categorias indisponíveis.');
  assert.equal(fields.get('nome').readOnly, true);
  await context.openProduct(1);
  assert.equal(elements.get('product-dialog').open, true);
  assert.equal(fields.get('nome').readOnly, true);
  assert.equal(elements.get('save-product-button').hidden, true);
});

test('customers retain filters, pagination and links to create artwork', async () => {
  const { elements, requests, context } = await openCatalogue({ role: 'cliente' });
  const card = elements.get('product-grid').children[0];
  const actions = card.children[1].children.at(-1);
  assert.deepEqual(actions.children.slice(1).map(link => link.href), ['/artes/stories?productId=1', '/artes/feed?productId=1', '/artes/a4?productId=1', '/artes/precificador?productId=1']);
  elements.get('category-filter').value = 'Higiene';
  elements.get('category-filter').listeners.get('change')();
  assert.match(requests.at(-1), /categoria=Higiene/);
  elements.get('next-page-button').listeners.get('click')();
  assert.match(requests.at(-1), /page=2/);
  context.clearFilters();
  assert.doesNotMatch(requests.at(-1), /categoria=/);
});

test('catalogue does not load data or enable mutations without a verified session', async () => {
  const { elements, fields, requests } = await openCatalogue({ role: null });
  assert.equal(requests.length, 0);
  assert.equal(elements.get('product-grid').children.length, 0);
  assert.equal(elements.get('results-kicker').textContent, 'Acesso não confirmado');
  assert.equal(fields.get('nome').readOnly, true);
  assert.equal(elements.get('image-upload').disabled, true);
  for (const id of ['new-product-button', 'save-product-button', 'delete-product-button']) {
    assert.match(markup, new RegExp(`id="${id}"[^>]*\\bdisabled`));
    assert.match(markup, new RegExp(`class="[^"]*admin-only[^"]*" id="${id}"`));
  }
});

test('new registration focuses EAN and saves the chosen manufacturer and group', async () => {
  const { context, fields, elements, mutations } = await openCatalogue();
  assert.equal(elements.get('new-product-button').hidden, false);
  assert.equal(elements.get('new-product-button').disabled, false);
  assert.equal(elements.get('save-product-button').hidden, false);
  assert.equal(fields.get('nome').readOnly, false);
  assert.equal(elements.get('cancel-dialog-button').textContent, 'Cancelar');
  context.openDialog();
  assert.equal(fields.get('ean').focused, true);
  assert.equal(elements.get('product-dialog').open, true);
  assert.ok(markup.indexOf('name="ean"') < markup.indexOf('id="image-upload"'));
  assert.ok(markup.indexOf('id="image-upload"') < markup.indexOf('name="nome"'));
  fields.get('ean').value = '07896007548400';
  fields.get('nome').value = 'Produto cadastrado';
  fields.get('fabricante').value = 'Vini Lady';
  fields.get('grupo').value = 'GENÉRICO';
  context.updateUploadHelp();
  assert.match(elements.get('upload-help').textContent, /07896007548400/);
  await context.saveProduct({ preventDefault() {} });
  assert.equal(mutations.length, 1);
  assert.equal(mutations[0].url, '/api/products');
  assert.equal(mutations[0].body.generico, true);
  assert.equal(mutations[0].body.fabricante, 'Vini Lady');
  assert.equal(mutations[0].body.ean, '07896007548400');
  assert.equal(elements.get('product-dialog').open, false);
});

test('group changes prioritize the default box and restore the product photo for other groups', async () => {
  const { context, fields, elements } = await openCatalogue();
  context.openDialog();
  fields.get('grupo').value = 'TARJADO';
  fields.get('grupo').listeners.get('change')();
  assert.equal(elements.get('dialog-image-preview').children[0].src, '/assets/imagens/tarjado.png');
  fields.get('grupo').value = 'GENÉRICO';
  fields.get('grupo').listeners.get('change')();
  assert.equal(elements.get('dialog-image-preview').children[0].src, '/assets/imagens/generico.png');
  fields.get('imagem_arquivo').value = 'imagens/foto.png';
  fields.get('grupo').value = 'TARJADO';
  fields.get('grupo').listeners.get('change')();
  assert.equal(elements.get('dialog-image-preview').children[0].src, '/assets/imagens/tarjado.png');
  fields.get('grupo').value = 'MIP';
  fields.get('grupo').listeners.get('change')();
  assert.equal(elements.get('dialog-image-preview').children[0].src, '/assets/imagens/foto.png');
});
