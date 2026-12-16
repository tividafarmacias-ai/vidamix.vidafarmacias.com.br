import { authFetch, sessionReady } from '../../auth-session.js';
import { createCameraScanner } from '../barcode/camera.js';
import { normalizeEan, isValidEan } from '../barcode/code.js';

const $ = id => document.getElementById(id);
const money = cents => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const selected = new Map();
let searchTimer;
let searchVersion = 0;
let scanner;
let busy = false;

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
async function request(url, options = {}) {
  const response = await authFetch(url, { ...options, signal: AbortSignal.timeout(20000) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Não foi possível concluir. Tente novamente.');
  return data;
}
function say(message, error = false, id = 'builder-status') {
  const target = $(id);
  target.textContent = message;
  target.classList.toggle('is-error', error);
}
function addProduct(product) {
  if (!product?.imagem_local_url) return say('Este produto não tem imagem disponível para criar artes.', true, 'catalog-status');
  if (!product?.id || selected.has(product.id)) {
    if (product?.id) say('Este produto já está na sua seleção.', false, 'catalog-status');
    return;
  }
  if (selected.size >= 50) return say('Sua campanha pode ter no máximo 50 produtos.', true, 'catalog-status');
  selected.set(product.id, { product, price: '', oldPrice: '' });
  renderSelected();
  say(`${product.nome} adicionado.`, false, 'catalog-status');
  const input = $('selected-products').querySelector(`[data-price="${product.id}"]`);
  input?.focus();
}
function productCard(product) {
  const card = node('article', 'catalog-result-card');
  if (product.imagem_local_url) {
    const image = node('img'); image.src = product.imagem_local_url; image.alt = ''; image.loading = 'lazy';
    image.addEventListener('error', () => image.remove()); card.append(image);
  } else card.append(node('span', 'catalog-result-placeholder', 'Sem imagem'));
  const copy = node('div');
  copy.append(node('strong', '', product.nome), node('span', '', product.fabricante || 'Produto do catálogo'), node('small', '', `EAN ${product.ean || 'não informado'}`));
  const hasImage = Boolean(product.imagem_local_url);
  const button = node('button', 'campanha-button secondary', !hasImage ? 'Sem imagem' : selected.has(product.id) ? 'Adicionado' : 'Adicionar');
  button.type = 'button'; button.disabled = !hasImage || selected.has(product.id) || selected.size >= 50;
  button.addEventListener('click', () => addProduct(product));
  card.append(copy, button);
  return card;
}
async function searchProducts() {
  const query = $('catalog-search').value.trim();
  const version = ++searchVersion;
  $('catalog-results').replaceChildren();
  if (!query) { say('Digite um nome, fabricante ou EAN para buscar.', false, 'catalog-status'); return; }
  say('Buscando no catálogo…', false, 'catalog-status');
  try {
    if (isValidEan(normalizeEan(query))) {
      try {
        const product = await request(`/api/products/by-ean/${encodeURIComponent(normalizeEan(query))}`);
        if (version !== searchVersion) return;
    if (product.status === 'ativo' && product.imagem_local_url) { addProduct(product); $('catalog-search').value = ''; return; }
      } catch { /* Show ordinary search results when the scanned code is unknown. */ }
    }
    const data = await request(`/api/products?${new URLSearchParams({ q: query, status: 'ativo', pageSize: '48', page: '1' })}`);
    if (version !== searchVersion) return;
    const items = data.items.filter(item => item.status === 'ativo');
    $('catalog-results').replaceChildren(...items.map(productCard));
    say(items.length ? `${items.length} produtos encontrados.` : 'Nenhum produto encontrado. Confira o nome ou o EAN.', false, 'catalog-status');
  } catch (error) { if (version === searchVersion) say(error.message, true, 'catalog-status'); }
}
function renderSelected() {
  $('selected-count').textContent = `${selected.size} / 50`;
  $('create-personal-campaign').disabled = busy || !selected.size;
  if (!selected.size) {
    $('selected-products').replaceChildren(node('p', 'campanha-empty', 'Os produtos escolhidos aparecerão aqui.'));
    return;
  }
  $('selected-products').replaceChildren(...[...selected.values()].map(({ product, price, oldPrice }) => {
    const card = node('article', 'selected-product-card');
    const heading = node('div', 'selected-product-info');
    heading.append(node('strong', '', product.nome), node('small', '', `EAN ${product.ean || '—'}`));
    const remove = node('button', 'selected-remove', 'Remover'); remove.type = 'button'; remove.setAttribute('aria-label', `Remover ${product.nome}`);
    remove.addEventListener('click', () => { selected.delete(product.id); renderSelected(); void searchProducts(); });
    heading.append(remove);
    const prices = node('div', 'selected-prices');
    const finalLabel = node('label', '', 'Por (R$)');
    const finalInput = node('input'); finalInput.type = 'text'; finalInput.inputMode = 'decimal'; finalInput.placeholder = '0,00'; finalInput.value = price; finalInput.dataset.price = product.id;
    finalInput.setAttribute('aria-label', `Preço final de ${product.nome}`);
    finalInput.addEventListener('input', () => { selected.get(product.id).price = finalInput.value; });
    finalLabel.append(finalInput);
    const oldLabel = node('label', '', 'De (R$) opcional');
    const oldInput = node('input'); oldInput.type = 'text'; oldInput.inputMode = 'decimal'; oldInput.placeholder = 'Sem preço antigo'; oldInput.value = oldPrice; oldInput.dataset.oldPrice = product.id;
    oldInput.setAttribute('aria-label', `Preço antigo de ${product.nome}`);
    oldInput.addEventListener('input', () => { selected.get(product.id).oldPrice = oldInput.value; });
    oldLabel.append(oldInput); prices.append(finalLabel, oldLabel);
    card.append(heading, prices); return card;
  }));
}
function cents(value, optional = false) {
  const text = String(value || '').trim().replace(/^R\$\s*/i, '');
  if (!text && optional) return null;
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(text)) return null;
  const normalized = text.replaceAll('.', '').replace(',', '.');
  const [integer, fraction = ''] = normalized.split('.');
  const result = Number(integer) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(result) && result > 0 ? result : null;
}
async function loadOwnCampaign() {
  const { items } = await request('/api/campanhas');
  const campaign = items.find(item => item.isOwn);
  if (!campaign) return;
  $('normal-builder').hidden = true;
  const panel = $('personal-campaign'); panel.hidden = false; panel.replaceChildren();
  panel.append(node('p', 'campanha-kicker', 'Sua campanha'), node('h2', '', campaign.name), node('p', '', `${campaign.productCount} produtos · criada para uso exclusivo da sua conta`));
  const actions = node('div', 'personal-campaign-actions');
  const feedback = node('p', 'campanha-help'); feedback.setAttribute('role', 'status'); feedback.setAttribute('aria-live', 'polite');
  const open = node('a', 'campanha-button', 'Ver produtos e criar artes'); open.href = `/campanha/ofertas?campaignId=${campaign.id}`;
  const remove = node('button', 'campanha-button danger', 'Remover campanha'); remove.type = 'button';
  remove.addEventListener('click', async () => {
    if (!window.confirm(`Remover “${campaign.name}” e liberar a criação de uma nova campanha?`)) return;
    remove.disabled = true;
    try { await request(`/api/campanhas/${campaign.id}`, { method: 'DELETE' }); window.location.reload(); }
    catch (error) { feedback.textContent = error.message; feedback.classList.add('is-error'); remove.disabled = false; }
  });
  actions.append(open, remove); panel.append(actions, feedback);
}
async function createCampaign() {
  if (busy || !selected.size) return;
  busy = true; renderSelected(); say('Salvando sua campanha…');
  try {
    const items = [...selected.values()].map(({ product, price, oldPrice }) => {
      const priceCents = cents(price);
      const oldPriceCents = cents(oldPrice, true);
      if (!priceCents) throw new Error(`Informe um preço final válido para ${product.nome}.`);
      if (oldPrice && !oldPriceCents) throw new Error(`Confira o preço antigo de ${product.nome}.`);
      if (oldPriceCents && oldPriceCents <= priceCents) throw new Error(`O preço “De” de ${product.nome} deve ser maior que o preço “Por”.`);
      return { productId: product.id, priceCents, oldPriceCents };
    });
    const data = await request('/api/campanhas', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: $('personal-campaign-name').value.trim(), items }) });
    selected.clear(); await loadOwnCampaign();
    say(`Campanha “${data.campaign.name}” criada com ${data.campaign.items.length} produtos.`);
  } catch (error) { say(error.message, true); }
  finally { busy = false; renderSelected(); }
}
async function scanCode(code) {
  $('barcode-panel').hidden = true;
  say(`Código ${code} lido. Buscando produto…`, false, 'catalog-status');
  try {
    const product = await request(`/api/products/by-ean/${encodeURIComponent(code)}`);
    if (product.status !== 'ativo') throw new Error('Este produto está inativo no catálogo.');
    if (!product.imagem_local_url) throw new Error('Este produto não tem imagem disponível para criar artes.');
    addProduct(product); $('catalog-search').value = ''; $('catalog-results').replaceChildren();
  } catch (error) { say(error.message, true, 'catalog-status'); }
}
function openScanner() {
  $('barcode-panel').hidden = false;
  scanner ||= createCameraScanner({ video: $('barcode-video'), onCode: scanCode,
    onState: state => { if (state === 'scanning') say('Câmera pronta. Aponte para um código de barras.', false, 'barcode-status'); },
    onError: message => say(message, true, 'barcode-status') });
  void scanner.start();
}
function closeScanner() { scanner?.stop(); $('barcode-panel').hidden = true; }

await sessionReady;
if (document.documentElement.dataset.userRole === 'cliente') {
  $('catalog-search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(searchProducts, 250); });
  $('catalog-search').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); clearTimeout(searchTimer); void searchProducts(); } });
  $('barcode-open').addEventListener('click', openScanner);
  $('barcode-close').addEventListener('click', closeScanner);
  $('create-personal-campaign').addEventListener('click', createCampaign);
  window.addEventListener('pagehide', closeScanner);
  say('Digite para buscar os produtos do catálogo.', false, 'catalog-status');
  try { await loadOwnCampaign(); } catch (error) { say(error.message, true); }
}
