import { authFetch, sessionReady } from '../../auth-session.js';
import { normalizeEan, isValidEan } from '../barcode/code.js';

const $ = id => document.getElementById(id);
const money = cents => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const selected = new Map();
let searchTimer;
let searchVersion = 0;
let scanMode = false;
let scanBusy = false;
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
  if (!response.ok) {
    const error = new Error(data.error || 'Não foi possível concluir. Tente novamente.');
    error.status = response.status;
    throw error;
  }
  return data;
}
function say(message, error = false, id = 'builder-status') {
  const target = $(id);
  target.textContent = message;
  target.classList.toggle('is-error', error);
}
function addProduct(product, { focusPrice = true, statusId = 'catalog-status' } = {}) {
  if (!product?.imagem_local_url) {
    if (statusId) say('Este produto não tem imagem disponível para criar artes.', true, statusId);
    return false;
  }
  if (!product?.id || selected.has(product.id)) {
    if (product?.id && statusId) say('Este produto já está na sua seleção.', false, statusId);
    return false;
  }
  if (selected.size >= 50) {
    if (statusId) say('Sua campanha pode ter no máximo 50 produtos.', true, statusId);
    return false;
  }
  selected.set(product.id, { product, price: '', oldPrice: '' });
  renderSelected();
  if (statusId) say(`${product.nome} adicionado.`, false, statusId);
  if (focusPrice) $('selected-products').querySelector(`[data-price="${product.id}"]`)?.focus();
  return true;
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
    const oldLabel = node('label', '', 'De (R$) opcional');
    const oldInput = node('input'); oldInput.type = 'text'; oldInput.inputMode = 'decimal'; oldInput.placeholder = 'Sem preço antigo'; oldInput.value = oldPrice; oldInput.dataset.oldPrice = product.id;
    oldInput.setAttribute('aria-label', `Preço antigo de ${product.nome}`);
    oldInput.addEventListener('input', () => { selected.get(product.id).oldPrice = oldInput.value; });
    oldLabel.append(oldInput);
    const finalLabel = node('label', '', 'Por (R$)');
    const finalInput = node('input'); finalInput.type = 'text'; finalInput.inputMode = 'decimal'; finalInput.placeholder = '0,00'; finalInput.value = price; finalInput.dataset.price = product.id;
    finalInput.setAttribute('aria-label', `Preço final de ${product.nome}`);
    finalInput.addEventListener('input', () => { selected.get(product.id).price = finalInput.value; });
    finalLabel.append(finalInput); prices.append(oldLabel, finalLabel);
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
  panel.append(node('h2', '', campaign.name), node('p', '', `${campaign.productCount} produtos · criada para uso exclusivo da sua conta`));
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
async function handleBarcodeSubmit(event) {
  event.preventDefault();
  if (scanBusy) return;
  const code = normalizeEan($('barcode-input').value);
  if (!isValidEan(code)) {
    say('EAN inválido. Leia o próximo código para continuar.', true, 'barcode-status');
    $('barcode-input').value = '';
    if (scanMode) $('barcode-input').focus();
    return;
  }
  scanBusy = true;
  $('barcode-input').disabled = true;
  say(`Buscando EAN ${code}…`, false, 'barcode-status');
  try {
    const product = await request(`/api/products/by-ean/${encodeURIComponent(code)}`);
    if (product.status !== 'ativo') throw new Error('Produto inativo no catálogo.');
    if (!product.imagem_local_url) throw new Error('Produto sem imagem disponível para criar artes.');
    if (selected.has(product.id)) say(`${product.nome} já está na campanha. Leia o próximo produto.`, false, 'barcode-status');
    else if (selected.size >= 50) say('Limite de 50 produtos atingido. Leia outro EAN depois de remover um item.', true, 'barcode-status');
    else {
      addProduct(product, { focusPrice: false, statusId: null });
      say(`${product.nome} confirmado e adicionado. Leia o próximo produto.`, false, 'barcode-status');
    }
  } catch (error) {
    say(error.status === 404 ? `EAN ${code} não encontrado no catálogo. Leia o próximo produto.` : error.message, error.status !== 404, 'barcode-status');
  } finally {
    $('barcode-input').value = '';
    $('barcode-input').disabled = false;
    scanBusy = false;
    if (scanMode) $('barcode-input').focus();
  }
}
function setScanMode(enabled) {
  scanMode = enabled;
  $('barcode-panel').hidden = !enabled;
  $('barcode-open').textContent = enabled ? 'Encerrar bipagem' : 'Bipar produtos';
  $('barcode-open').classList.toggle('is-active', enabled);
  if (enabled) {
    say('Modo leitor ativo. Cada EAN seguido de Enter confirma ou avança.', false, 'barcode-status');
    $('barcode-input').focus();
  } else { $('barcode-open').focus(); }
}

await sessionReady;
if (document.documentElement.dataset.userRole === 'cliente') {
  $('catalog-search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(searchProducts, 250); });
  $('catalog-search').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); clearTimeout(searchTimer); void searchProducts(); } });
  $('barcode-open').addEventListener('click', () => setScanMode(!scanMode));
  $('barcode-close').addEventListener('click', () => setScanMode(false));
  $('barcode-form').addEventListener('submit', handleBarcodeSubmit);
  $('create-personal-campaign').addEventListener('click', createCampaign);
  say('Digite para buscar os produtos do catálogo.', false, 'catalog-status');
  try { await loadOwnCampaign(); } catch (error) { say(error.message, true); }
}
