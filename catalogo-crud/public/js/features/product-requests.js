import { authFetch, sessionReady } from '../auth-session.js';

const specs = [
  ['nome', 'Nome do produto', 255, 'Ex.: Shampoo 200 ml'],
  ['ean', 'Código de barras (EAN)', 64, 'Se conseguir identificar na embalagem'],
  ['subtitulo', 'Apresentação / complemento', 500, 'Ex.: fragrância, dosagem, tamanho ou quantidade'],
  ['fabricante', 'Fabricante / marca', 255, 'Informe se souber'],
  ['categoria_produtos', 'Categoria', 255, 'Ex.: Higiene pessoal'],
  ['grupo', 'Grupo', 40],
  ['principio_ativo', 'Princípio ativo', 255, 'Se for conhecido'],
  ['observacoes', 'Outras informações', 4000, 'Conte o que você sabe e o que pode ajudar a identificar o produto.'],
];
const labels = { pendente: 'Pendente', aprovado: 'Aprovado', cancelado: 'Cancelado' };
const $ = id => document.getElementById(id);
const state = { admin: false, page: 1, pages: 1, loading: null, selected: null, busy: false, preview: null };

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function message(id, text = '') {
  $(id).textContent = text;
  $(id).hidden = !text;
}

function buildFields(host, prefix, review = false) {
  for (const [name, label, limit, placeholder] of specs) {
    if (review && name === 'observacoes') continue;
    const wrapper = element('label', undefined, `request-field${name === 'observacoes' ? ' wide' : ''}`);
    wrapper.htmlFor = `${prefix}-${name}`;
    wrapper.append(element('span', `${label}${review && name === 'nome' ? ' *' : ''}`));
    const input = element(name === 'observacoes' ? 'textarea' : name === 'grupo' ? 'select' : 'input');
    input.name = name;
    input.id = wrapper.htmlFor;
    if (name === 'grupo') {
      for (const group of ['', 'NÃO MEDICAMENTO', 'MIP', 'TARJADO', 'GENÉRICO']) {
        const option = element('option', group || 'Não informado');
        option.value = group;
        input.append(option);
      }
    } else {
      input.maxLength = limit;
      input.placeholder = placeholder || '';
      if (name === 'observacoes') input.rows = 4;
      else input.type = 'text';
      if (name === 'ean') input.inputMode = 'numeric';
    }
    input.required = review && name === 'nome';
    wrapper.append(input);
    host.append(wrapper);
  }
}

async function request(url, options = {}) {
  const response = await authFetch(url, { signal: AbortSignal.timeout(45000), ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Não foi possível concluir. Tente novamente.');
  return data;
}

function date(value) { return new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); }
function title(item) { return item.productName || item.data.nome || (item.data.ean ? `EAN ${item.data.ean}` : 'Produto a identificar'); }

function badge(status) {
  const node = element('span', labels[status], 'request-badge');
  node.dataset.status = status;
  return node;
}

function card(item) {
  const node = element('article', undefined, 'request-card');
  const info = element('div', undefined, 'request-card-info');
  info.append(badge(item.status), element('h3', title(item)), element('p', `#${item.id} · Enviada em ${date(item.createdAt)}`));
  if (item.requester) info.append(element('p', `Cliente: ${item.requester.name} · Conta ${item.requester.id}`));
  const summary = item.data.subtitulo || item.data.observacoes;
  if (summary) info.append(element('p', summary.length > 160 ? `${summary.slice(0, 160)}…` : summary));
  const open = element('button', state.admin && item.status === 'pendente' ? 'Analisar pedido' : 'Ver detalhes', 'request-button');
  open.type = 'button';
  open.setAttribute('aria-label', `${open.textContent}: solicitação ${item.id}`);
  open.addEventListener('click', () => void showDetail(item.id));
  node.append(info, open);
  return node;
}

async function loadList() {
  state.loading?.abort();
  const controller = new AbortController();
  state.loading = controller;
  $('requests-list').setAttribute('aria-busy', 'true');
  $('requests-previous').disabled = $('requests-next').disabled = true;
  message('requests-status', 'Carregando solicitações…');
  $('requests-status').classList.remove('request-error');
  try {
    const params = new URLSearchParams({ status: $('requests-filter').value, page: state.page });
    const data = await request(`/api/product-requests?${params}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]) });
    if (controller.signal.aborted) return;
    state.page = data.pagination.page;
    state.pages = data.pagination.totalPages;
    $('requests-list').replaceChildren(...data.items.map(card));
    $('request-counts').replaceChildren(...Object.entries(data.counts).map(([status, count]) => {
      const node = element('div', undefined, 'request-count');
      node.append(element('strong', count), element('span', `${labels[status]}s`));
      return node;
    }));
    $('request-counts').hidden = false;
    message('requests-status', data.items.length ? (data.pagination.total === 1 ? '1 solicitação encontrada.' : `${data.pagination.total} solicitações encontradas.`)
      : $('requests-filter').value ? 'Nenhuma solicitação com este status.' : 'Nenhuma solicitação por aqui ainda.');
    $('requests-page').textContent = `Página ${state.page} de ${state.pages}`;
    $('requests-pagination').hidden = state.pages <= 1;
    $('requests-previous').disabled = state.page <= 1;
    $('requests-next').disabled = state.page >= state.pages;
  } catch (error) {
    if (controller.signal.aborted) return;
    $('requests-list').replaceChildren();
    $('request-counts').hidden = $('requests-pagination').hidden = true;
    message('requests-status', `${error.message} Use “Atualizar lista” para tentar novamente.`);
    $('requests-status').classList.add('request-error');
  } finally {
    if (state.loading === controller) $('requests-list').setAttribute('aria-busy', 'false');
  }
}

function showForm(open) {
  $('new-request-panel').hidden = !open;
  $('new-request').setAttribute('aria-expanded', String(open));
  if (open) $('request-nome').focus();
  else $('new-request').focus();
}

function clearPreview() {
  if (state.preview) URL.revokeObjectURL(state.preview);
  state.preview = null;
  $('request-image-preview').hidden = true;
  $('request-image-preview').querySelector('img').removeAttribute('src');
}

async function submitRequest(event) {
  event.preventDefault();
  if (state.busy || !$('request-form').reportValidity()) return;
  const body = new FormData($('request-form'));
  const file = $('request-image').files[0];
  if (!specs.some(([name]) => String(body.get(name) || '').trim()) && !file) {
    message('request-form-error', 'Informe ao menos um dado do produto ou envie uma foto.');
    return;
  }
  if (file?.size > 10_000_000) { message('request-form-error', 'A foto deve ter até 10 MB.'); return; }
  if (!file) body.delete('image');
  state.busy = true;
  $('request-fields').disabled = $('new-request').disabled = true;
  $('send-request').textContent = 'Enviando…';
  message('request-form-error');
  try {
    const item = await request('/api/product-requests', { method: 'POST', body });
    $('request-form').reset();
    clearPreview();
    $('new-request-panel').hidden = true;
    $('new-request').setAttribute('aria-expanded', 'false');
    message('requests-feedback', `Solicitação #${item.id} enviada! Você pode acompanhar a análise nesta lista.`);
    $('requests-filter').value = '';
    state.page = 1;
    await loadList();
  } catch (error) { message('request-form-error', error.message); }
  finally {
    state.busy = false;
    $('request-fields').disabled = $('new-request').disabled = false;
    $('send-request').textContent = 'Enviar solicitação';
    if ($('new-request-panel').hidden) $('new-request').focus();
  }
}

function renderDetail(item) {
  const host = $('request-detail');
  host.replaceChildren(badge(item.status));
  const facts = element('dl', undefined, 'request-detail-data');
  function fact(label, value) {
    if (!value) return;
    const entry = element('div');
    entry.append(element('dt', label), element('dd', value));
    facts.append(entry);
  }
  fact('Enviado em', date(item.createdAt));
  if (item.requester) fact('Solicitante', `${item.requester.name} · Conta ${item.requester.id}`);
  for (const [name, label] of specs) fact(label, item.data[name]);
  if (item.reviewedAt) fact('Analisado em', date(item.reviewedAt));
  if (item.reviewer) fact('Responsável', item.reviewer.name);
  host.append(facts);
  if (item.imageUrl) {
    const photo = element('img', undefined, 'request-detail-image');
    photo.src = item.imageUrl;
    photo.alt = 'Foto enviada na solicitação';
    host.append(photo);
  }
  if (item.reviewNote) host.append(element('p', `Mensagem do administrador: ${item.reviewNote}`, 'request-review-note'));
  if (item.status === 'aprovado') {
    host.append(element('p', item.productId ? `Produto cadastrado: ${item.productName} (nº ${item.productId}).` : 'O produto aprovado não está mais disponível no catálogo.'));
    if (item.productId) {
      const link = element('a', 'Abrir catálogo', 'request-button');
      link.href = '/catalogo';
      host.append(link);
    }
  }
  if (state.admin && item.status === 'pendente') {
    $('request-review').reset();
    for (const [name] of specs) if (name !== 'observacoes') $(`review-${name}`).value = item.data[name] || '';
    $('cancel-confirmation').open = false;
    $('request-review').hidden = false;
  }
}

async function showDetail(id) {
  if (state.busy) return;
  state.selected = id;
  $('request-dialog-title').textContent = `Solicitação #${id}`;
  $('request-detail').replaceChildren();
  $('request-review').hidden = true;
  message('review-error');
  message('request-detail-status', 'Carregando dados…');
  $('request-dialog').showModal();
  try {
    const item = await request(`/api/product-requests/${id}`);
    if (state.selected !== id || !$('request-dialog').open) return;
    message('request-detail-status');
    renderDetail(item);
  } catch (error) {
    if (state.selected === id && $('request-dialog').open) message('request-detail-status', `${error.message} Feche e tente abrir novamente.`);
  }
}

async function decide(action) {
  if (state.busy || !state.selected) return;
  if (action === 'approve' && !$('request-review').reportValidity()) return;
  const body = { reviewNote: $('review-note').value };
  if (action === 'approve') body.product = Object.fromEntries(new FormData($('request-review')));
  state.busy = true;
  $('review-fields').disabled = $('approve-request').disabled = $('close-request-dialog').disabled = true;
  message('review-error');
  message('request-detail-status', action === 'approve' ? 'Cadastrando produto…' : 'Cancelando solicitação…');
  try {
    const item = await request(`/api/product-requests/${state.selected}/${action}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    $('request-dialog').close();
    message('requests-feedback', action === 'approve'
      ? `Solicitação #${item.id} aprovada. Produto #${item.productId} cadastrado no catálogo.`
      : `Solicitação #${item.id} cancelada.`);
    await loadList();
  } catch (error) { message('review-error', error.message); }
  finally {
    state.busy = false;
    $('review-fields').disabled = $('approve-request').disabled = $('close-request-dialog').disabled = false;
    message('request-detail-status');
  }
}

buildFields($('request-inputs'), 'request');
buildFields($('review-inputs'), 'review', true);
$('new-request').addEventListener('click', () => showForm($('new-request-panel').hidden));
$('hide-request-form').addEventListener('click', () => showForm(false));
$('request-form').addEventListener('submit', event => void submitRequest(event));
$('request-form').addEventListener('input', () => message('request-form-error'));
$('request-image').addEventListener('change', () => {
  clearPreview();
  const file = $('request-image').files[0];
  if (!file) return;
  if (file.size > 10_000_000) { message('request-form-error', 'A foto deve ter até 10 MB.'); return; }
  message('request-form-error');
  state.preview = URL.createObjectURL(file);
  $('request-image-preview').querySelector('img').src = state.preview;
  $('request-image-preview').hidden = false;
});
$('remove-request-image').addEventListener('click', () => { $('request-image').value = ''; clearPreview(); });
$('requests-filter').addEventListener('change', () => { state.page = 1; void loadList(); });
$('requests-refresh').addEventListener('click', () => void loadList());
$('requests-previous').addEventListener('click', () => { state.page -= 1; void loadList(); });
$('requests-next').addEventListener('click', () => { state.page += 1; void loadList(); });
$('close-request-dialog').addEventListener('click', () => $('request-dialog').close());
$('request-dialog').addEventListener('cancel', event => { if (state.busy) event.preventDefault(); });
$('request-dialog').addEventListener('close', () => { state.selected = null; });
$('request-review').addEventListener('submit', event => { event.preventDefault(); void decide('approve'); });
$('cancel-request').addEventListener('click', () => void decide('cancel'));
window.addEventListener('beforeunload', event => { if (state.busy) { event.preventDefault(); event.returnValue = ''; } });

const session = await sessionReady;
if (session) {
  state.admin = session.user.role === 'admin';
  $('new-request').disabled = $('requests-filter').disabled = $('requests-refresh').disabled = false;
  if (state.admin) {
    $('requests-title').textContent = 'Pedidos de cadastro';
    $('requests-description').textContent = 'Analise os produtos enviados pelos clientes. Revise os dados para aprovar o cadastro ou cancele a solicitação.';
    $('requests-list-title').textContent = 'Solicitações recebidas';
    $('requests-filter').value = 'pendente';
  }
  if (window.location.hash === '#nova') showForm(true);
  await loadList();
} else message('requests-status', 'Não foi possível verificar seu acesso. Recarregue a página para tentar novamente.');
