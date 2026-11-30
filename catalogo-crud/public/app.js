import { authFetch, sessionReady } from './js/auth-session.js';

const state = {
  canManage: false,
  page: 1,
  pageSize: 48,
  query: '',
  category: '',
  status: '',
  image: 'com',
  pagination: { page: 1, pageSize: 48, total: 0, totalPages: 1 },
  editingId: null,
  categories: [],
  manufacturers: [],
  groups: [],
  requestId: 0,
};

const numberFormatter = new Intl.NumberFormat('pt-BR');
const formatNumber = (value) => numberFormatter.format(value);

const elements = {
  search: document.querySelector('#search-input'),
  category: document.querySelector('#category-filter'),
  categoryChips: document.querySelector('#category-chips'),
  status: document.querySelector('#status-filter'),
  image: document.querySelector('#image-filter'),
  categoryOptions: document.querySelector('#category-options'),
  grid: document.querySelector('#product-grid'),
  resultsKicker: document.querySelector('#results-kicker'),
  resultsTitle: document.querySelector('#results-title'),
  previousPage: document.querySelector('#previous-page-button'),
  nextPage: document.querySelector('#next-page-button'),
  pageIndicator: document.querySelector('#page-indicator'),
  dialog: document.querySelector('#product-dialog'),
  form: document.querySelector('#product-form'),
  dialogKicker: document.querySelector('#dialog-kicker'),
  dialogTitle: document.querySelector('#dialog-title'),
  deleteButton: document.querySelector('#delete-product-button'),
  saveButton: document.querySelector('#save-product-button'),
  imagePreview: document.querySelector('#dialog-image-preview'),
  imageCaption: document.querySelector('#image-caption'),
  imageFile: document.querySelector('#image-upload'),
  toast: document.querySelector('#toast'),
};

let toastTimer;
let searchTimer;
let selectedImagePreviewUrl = null;

async function requestJson(url, options = {}) {
  const { headers, ...requestOptions } = options;
  const response = await authFetch(url, {
    ...requestOptions,
    headers: { Accept: 'application/json', ...headers },
  });

  if (response.status === 204) return null;

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Não foi possível concluir a operação.');
  }
  return data;
}

function showToast(message, isError = false) {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.toggle('error', isError);
  elements.toast.hidden = false;
  toastTimer = setTimeout(() => {
    elements.toast.hidden = true;
  }, 4200);
}

function createElement(tagName, className, textContent) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (textContent !== undefined && textContent !== null) element.textContent = textContent;
  return element;
}

function attachImage(container, product) {
  const frame = createElement('div', 'product-image-frame');
  if (!product.possui_imagem_local || !product.imagem_local_url) {
    frame.append(createElement('div', 'image-placeholder', '⌁'));
    container.append(frame);
    return;
  }

  const image = new Image();
  image.alt = product.nome || 'Imagem do produto';
  image.loading = 'lazy';
  image.decoding = 'async';
  image.src = product.imagem_local_url;
  image.addEventListener('error', () => {
    image.remove();
    if (!frame.childElementCount) frame.append(createElement('div', 'image-placeholder', '⌁'));
  });
  frame.append(image);
  container.append(frame);
}

function renderProductCard(product) {
  const card = createElement('article', 'product-card');
  card.dataset.productId = product.id;

  const image = createElement('div', 'product-image');
  attachImage(image, product);

  const content = createElement('div', 'product-card-content');
  const meta = createElement('div', 'product-card-meta');
  const category = createElement(
    'span',
    `badge ${product.status === 'inativo' ? 'inactive' : ''}`,
    product.categoria_produtos || (product.status === 'inativo' ? 'Inativo' : 'Sem categoria'),
  );
  meta.append(category);
  if (product.produto_destaque) {
    const featured = createElement('span', 'favorite-dot');
    featured.title = 'Produto em destaque';
    featured.setAttribute('aria-label', 'Produto em destaque');
    meta.append(featured);
  }

  const title = createElement('h4', null, product.nome || 'Produto sem nome');
  const subtitle = createElement('p', 'product-subtitle', product.subtitulo || product.fabricante || 'Sem subtítulo');
  const footer = createElement('div', 'product-footer');
  footer.append(createElement('span', null, product.ean ? `EAN ${product.ean}` : `ID ${product.id}`));
  footer.append(createElement('span', null, product.fabricante || product.grupo || 'Sem fabricante'));

  const actions = createElement('div', 'product-card-actions');
  const openButton = createElement('button', 'product-open-button', 'Detalhes');
  openButton.type = 'button';
  openButton.setAttribute('aria-label', `Ver detalhes de ${product.nome}`);
  openButton.addEventListener('click', () => openProduct(product.id));

  const storyLink = createElement('a', 'product-story-action', 'Story');
  storyLink.href = `/artes/stories?productId=${encodeURIComponent(String(product.id))}`;
  storyLink.setAttribute('aria-label', `Criar Story para ${product.nome}`);
  storyLink.append(createElement('span', 'product-story-action-icon', '→'));
  const feedLink = createElement('a', 'product-story-action', 'Feed');
  feedLink.href = `/artes/feed?productId=${encodeURIComponent(String(product.id))}`;
  feedLink.setAttribute('aria-label', `Criar Feed para ${product.nome}`);
  feedLink.append(createElement('span', 'product-story-action-icon', '→'));
  const a4Link = createElement('a', 'product-story-action', 'A4');
  a4Link.href = `/artes/a4?productId=${encodeURIComponent(String(product.id))}`;
  a4Link.setAttribute('aria-label', `Criar página A4 com ${product.nome}`);
  a4Link.append(createElement('span', 'product-story-action-icon', '→'));
  const priceTagLink = createElement('a', 'product-story-action product-price-tag-action', 'Precificador');
  priceTagLink.href = `/artes/precificador?productId=${encodeURIComponent(String(product.id))}`;
  priceTagLink.setAttribute('aria-label', `Criar precificador de ${product.nome}`);
  priceTagLink.append(createElement('span', 'product-story-action-icon', '→'));
  actions.append(openButton, storyLink, feedLink, a4Link, priceTagLink);

  content.append(meta, title, subtitle, footer, actions);
  card.append(image, content);
  return card;
}

function renderSkeletons() {
  elements.grid.replaceChildren(...Array.from({ length: 12 }, () => createElement('div', 'skeleton')));
}

function renderProducts(data) {
  const { items, pagination } = data;
  state.pagination = pagination;
  elements.grid.replaceChildren(...items.map(renderProductCard));
  
  elements.grid.hidden = items.length === 0;

  const start = pagination.total === 0 ? 0 : ((pagination.page - 1) * pagination.pageSize) + 1;
  const end = Math.min(pagination.page * pagination.pageSize, pagination.total);
  elements.resultsKicker.textContent = pagination.total
    ? `Mostrando ${formatNumber(start)}–${formatNumber(end)} de ${formatNumber(pagination.total)}`
    : 'Nenhum resultado';
  elements.resultsTitle.textContent = pagination.total === 1 ? '1 produto' : `${formatNumber(pagination.total)} produtos`;
  elements.pageIndicator.textContent = `${pagination.page} / ${pagination.totalPages}`;
  elements.previousPage.disabled = pagination.page <= 1;
  elements.nextPage.disabled = pagination.page >= pagination.totalPages;
}

async function loadCategories() {
  const response = await requestJson('/api/categories');
  const currentValue = state.category;
  state.categories = response.items;

  const categoryOptions = response.items.map((category) => {
    const option = document.createElement('option');
    option.value = category.nome;
    option.textContent = `${category.nome} (${formatNumber(category.total)})`;
    return option;
  });
  elements.category.replaceChildren(new Option('Todas as categorias', ''), ...categoryOptions);
  elements.category.value = currentValue;
  elements.categoryOptions.replaceChildren(
    ...response.items.map((category) => new Option(category.nome, category.nome)),
  );
  renderCategoryChips();
}

function renderCategoryChips() {
  if (!elements.categoryChips) return;

  const fragment = document.createDocumentFragment();
  const categories = [
    { nome: 'Todas', total: null, value: '' },
    ...state.categories.map((category) => ({ ...category, value: category.nome })),
  ];

  categories.forEach((category) => {
    const chip = createElement('button', 'category-chip');
    chip.type = 'button';
    chip.dataset.category = category.value;
    const selected = state.category === category.value;
    chip.classList.toggle('is-active', selected);
    chip.setAttribute('aria-pressed', String(selected));
    chip.append(createElement('span', null, category.nome));
    if (category.total !== null) {
      chip.append(createElement('small', null, formatNumber(category.total)));
    }
    chip.addEventListener('click', () => setCategoryFilter(category.value));
    fragment.append(chip);
  });

  elements.categoryChips.replaceChildren(fragment);
}

function setCategoryFilter(category) {
  state.page = 1;
  state.category = category;
  elements.category.value = category;
  renderCategoryChips();
  loadProducts();
}

function productsUrl() {
  const parameters = new URLSearchParams({
    page: String(state.page),
    pageSize: String(state.pageSize),
  });
  if (state.query) parameters.set('q', state.query);
  if (state.category) parameters.set('categoria', state.category);
  if (state.status) parameters.set('status', state.status);
  if (state.image) parameters.set('imagem', state.image);
  return `/api/products?${parameters.toString()}`;
}

async function loadProducts() {
  const currentRequest = ++state.requestId;
  renderSkeletons();
  try {
    const response = await requestJson(productsUrl());
    if (currentRequest === state.requestId) renderProducts(response);
  } catch (error) {
    if (currentRequest !== state.requestId) return;
    elements.grid.replaceChildren();
    elements.grid.hidden = true;
    elements.resultsKicker.textContent = 'Não foi possível carregar';
    elements.resultsTitle.textContent = 'Tente novamente';
    showToast(error.message, true);
  }
}

function setFormValue(name, value) {
  const field = elements.form.elements.namedItem(name);
  if (!field) return;
  if (field.type === 'checkbox') {
    field.checked = Boolean(value);
  } else {
    field.value = value ?? '';
  }
}

function formValue(name) {
  const field = elements.form.elements.namedItem(name);
  return field?.type === 'checkbox' ? field.checked : field?.value ?? '';
}

function resetForm() {
  clearSelectedImagePreview();
  elements.form.reset();
  elements.imageFile.setCustomValidity('');
  setFormValue('status', 'ativo');
  setFormValue('direcao_imagem', 'vertical');
  setFormValue('imagem_arquivo', '');
  elements.form.querySelector('.registration-extra').open = false;
}

function clearSelectedImagePreview() {
  if (selectedImagePreviewUrl) URL.revokeObjectURL(selectedImagePreviewUrl);
  selectedImagePreviewUrl = null;
}

function renderDialogImage(product) {
  elements.imagePreview.replaceChildren();
  const localUrl = product?.imagem_local_url;

  if (localUrl) {
    const image = new Image();
    image.alt = product.nome || 'Imagem do produto';
    image.src = localUrl;
    image.addEventListener('error', () => renderDialogImage(null));
    elements.imagePreview.append(image);
    elements.imageCaption.textContent = product.imagem_padrao ? `Caixinha padrão de ${product.grupo}.` : 'Imagem do produto disponível.';
    return;
  }

  elements.imagePreview.append(createElement('span', null, '⌁'), createElement('p', null, 'Sem imagem'));
  elements.imageCaption.textContent = state.canManage
    ? 'Envie uma imagem ou selecione um grupo com caixinha padrão configurada.'
    : 'Este produto ainda não possui imagem disponível.';
}

function previewTypedImage() {
  const group = state.groups.find((item) => item.nome === formValue('grupo'));
  if (group?.imagem_local_url) {
    return renderDialogImage({ ...group, grupo: group.nome, imagem_padrao: true });
  }
  if (elements.imageFile?.files?.length) return previewSelectedImage();
  const localFile = String(formValue('imagem_arquivo') || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!localFile.startsWith('imagens/') || localFile.includes('..')) {
    return renderDialogImage(null);
  }
  renderDialogImage({
    nome: formValue('nome') || 'Imagem do produto',
    imagem_local_url: `/assets/${localFile.split('/').map(encodeURIComponent).join('/')}`,
    imagem_status: 'manual',
  });
}

function previewSelectedImage() {
  const file = elements.imageFile?.files?.[0];
  if (!file) {
    elements.imageFile.setCustomValidity('');
    clearSelectedImagePreview();
    previewTypedImage();
    return;
  }
  if (file.size > 10_000_000) {
    elements.imageFile.setCustomValidity('A imagem excede o limite de 10 MB.');
    elements.imageFile.reportValidity();
    return;
  }
  elements.imageFile.setCustomValidity('');
  clearSelectedImagePreview();
  const group = state.groups.find((item) => item.nome === formValue('grupo'));
  if (group?.imagem_local_url) {
    return renderDialogImage({ ...group, grupo: group.nome, imagem_padrao: true });
  }
  selectedImagePreviewUrl = URL.createObjectURL(file);
  renderDialogImage({
    nome: formValue('nome') || 'Imagem do produto',
    imagem_local_url: selectedImagePreviewUrl,
    imagem_status: 'upload',
  });
  elements.imageCaption.textContent = `Imagem selecionada: ${file.name}. Ela será enviada ao salvar.`;
}

function openDialog(product = null) {
  if (!product && !state.canManage) return;
  state.editingId = product?.id ?? null;
  resetForm();

  if (product) {
    elements.dialogKicker.textContent = `Produto #${product.id}`;
    elements.dialogTitle.textContent = state.canManage ? 'Editar produto' : 'Detalhes do produto';
    elements.saveButton.textContent = 'Salvar alterações';
    elements.deleteButton.hidden = !state.canManage;

    if (product.fabricante && !Array.from(elements.form.elements.namedItem('fabricante').options).some((option) => option.value === product.fabricante)) {
      elements.form.elements.namedItem('fabricante').append(new Option(product.fabricante, product.fabricante));
    }
    if (product.grupo && !Array.from(elements.form.elements.namedItem('grupo').options).some((option) => option.value === product.grupo)) {
      elements.form.elements.namedItem('grupo').append(new Option(product.grupo, product.grupo));
    }
    [
      'nome', 'subtitulo', 'caracteres', 'grupo', 'principio_ativo', 'ms', 'fabricante',
      'categoria_id', 'categoria_produtos', 'categoria_nome', 'frases_encarte', 'status',
      'data_vigencia_inicio', 'data_vigencia_fim', 'generico', 'produto_destaque', 'ean',
      'direcao_imagem', 'imagem_url', 'imagem_arquivo',
    ].forEach((field) => setFormValue(field, product[field]));
  } else {
    elements.dialogKicker.textContent = 'Novo registro';
    elements.dialogTitle.textContent = 'Adicionar produto';
    elements.saveButton.textContent = 'Criar produto';
    elements.deleteButton.hidden = true;
  }

  updateGroupHelp();
  updateUploadHelp();
  renderDialogImage(product);
  elements.dialog.showModal();
  // Opening product details should not immediately cover the mobile screen with a keyboard.
  if (!state.canManage || window.matchMedia('(max-width: 900px)').matches) {
    document.querySelector('#close-dialog-button').focus({ preventScroll: true });
  } else {
    elements.form.elements.namedItem(product ? 'nome' : 'ean').focus();
  }
}

function closeDialog() {
  if (elements.dialog.open) elements.dialog.close();
  clearSelectedImagePreview();
  state.editingId = null;
}

async function openProduct(id) {
  try {
    const product = await requestJson(`/api/products/${id}`);
    openDialog(product);
  } catch (error) {
    showToast(error.message, true);
  }
}

function payloadFromForm() {
  const fields = [
    'nome', 'subtitulo', 'caracteres', 'grupo', 'principio_ativo', 'ms', 'fabricante',
    'categoria_id', 'categoria_produtos', 'categoria_nome', 'frases_encarte', 'status',
    'data_vigencia_inicio', 'data_vigencia_fim', 'ean', 'direcao_imagem', 'imagem_url', 'imagem_arquivo',
  ];
  const payload = Object.fromEntries(fields.map((field) => [field, formValue(field)]));
  payload.generico = formValue('grupo') === 'GENÉRICO';
  payload.produto_destaque = formValue('produto_destaque');
  return payload;
}

async function uploadProductImage(productId, file) {
  if (!state.canManage) throw new Error('Seu acesso ao catálogo permite apenas consulta.');
  const formData = new FormData();
  formData.append('image', file, file.name);
  return requestJson(`/api/products/${productId}/image`, {
    method: 'POST',
    body: formData,
  });
}

async function saveProduct(event) {
  event.preventDefault();
  if (!state.canManage) return;
  if (!elements.form.reportValidity()) return;
  const name = String(formValue('nome')).trim();
  if (!name) {
    showToast('Informe o nome do produto.', true);
    elements.form.elements.namedItem('nome').focus();
    return;
  }

  elements.saveButton.disabled = true;
  elements.saveButton.textContent = 'Salvando…';

  try {
    const editing = Number.isInteger(state.editingId);
    let product = await requestJson(editing ? `/api/products/${state.editingId}` : '/api/products', {
      method: editing ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payloadFromForm()),
    });
    const selectedImage = elements.imageFile?.files?.[0];
    if (selectedImage) {
      if (!editing) {
        state.editingId = product.id;
        elements.dialogKicker.textContent = `Produto #${product.id}`;
        elements.dialogTitle.textContent = 'Editar produto';
        elements.deleteButton.hidden = false;
      }
      elements.saveButton.textContent = 'Enviando imagem...';
      product = await uploadProductImage(product.id, selectedImage);
    }
    closeDialog();
    if (!editing) state.page = 1;
    await Promise.all([loadCategories(), loadProducts()]);
    showToast(editing ? `${product.nome} foi atualizado.` : `${product.nome} foi criado.`);
  } catch (error) {
    showToast(error.message, true);
  } finally {
    elements.saveButton.disabled = false;
    elements.saveButton.textContent = state.editingId === null ? 'Criar produto' : 'Salvar alterações';
  }
}

async function deleteCurrentProduct() {
  if (!state.canManage) return;
  if (!Number.isInteger(state.editingId)) return;
  const productName = String(formValue('nome') || 'este produto');
  if (!window.confirm(`Excluir “${productName}”? Esta ação remove apenas o registro; a imagem local será preservada.`)) {
    return;
  }

  elements.deleteButton.disabled = true;
  try {
    await requestJson(`/api/products/${state.editingId}`, { method: 'DELETE' });
    closeDialog();
    await Promise.all([loadCategories(), loadProducts()]);
    showToast('Produto excluído.');
  } catch (error) {
    showToast(error.message, true);
  } finally {
    elements.deleteButton.disabled = false;
  }
}

function clearFilters() {
  state.page = 1;
  state.query = '';
  state.category = '';
  state.status = '';
  state.image = 'com';
  elements.search.value = '';
  elements.category.value = '';
  elements.status.value = '';
  elements.image.value = 'com';
  renderCategoryChips();
  loadProducts();
}

function bindEvents() {
  document.querySelector('#new-product-button').addEventListener('click', () => openDialog());
  document.querySelector('#close-dialog-button').addEventListener('click', closeDialog);
  document.querySelector('#cancel-dialog-button').addEventListener('click', closeDialog);
  document.querySelector('#clear-filters-button').addEventListener('click', clearFilters);
  elements.form.addEventListener('submit', saveProduct);
  elements.form.addEventListener('invalid', (event) => {
    const details = event.target.closest('.registration-extra');
    if (details) details.open = true;
  }, true);
  elements.deleteButton.addEventListener('click', deleteCurrentProduct);
  elements.form.elements.namedItem('imagem_arquivo').addEventListener('input', previewTypedImage);
  elements.imageFile.addEventListener('change', previewSelectedImage);
  elements.form.elements.namedItem('ean').addEventListener('input', updateUploadHelp);
  elements.form.elements.namedItem('grupo').addEventListener('change', () => {
    updateGroupHelp();
    previewTypedImage();
  });
  bindReferenceEvents();

  elements.search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.page = 1;
      state.query = elements.search.value.trim();
      loadProducts();
    }, 260);
  });

  elements.category.addEventListener('change', () => {
    setCategoryFilter(elements.category.value);
  });
  elements.status.addEventListener('change', () => {
    state.page = 1;
    state.status = elements.status.value;
    loadProducts();
  });
  elements.image.addEventListener('change', () => {
    state.page = 1;
    state.image = elements.image.value;
    loadProducts();
  });
  elements.previousPage.addEventListener('click', () => {
    if (state.pagination.page <= 1) return;
    state.page = state.pagination.page - 1;
    loadProducts();
  });
  elements.nextPage.addEventListener('click', () => {
    if (state.pagination.page >= state.pagination.totalPages) return;
    state.page = state.pagination.page + 1;
    loadProducts();
  });
}

function updateUploadHelp() {
  const ean = String(formValue('ean')).trim();
  document.querySelector('#upload-help').textContent = /^\d{8,14}$/.test(ean)
    ? `A imagem será vinculada ao EAN ${ean} ao salvar. Até 10 MB.`
    : 'PNG, JPG, WebP, GIF ou AVIF. Até 10 MB. Informe o EAN para identificar o arquivo enviado.';
}

function updateGroupHelp() {
  const group = state.groups.find((item) => item.nome === formValue('grupo'));
  document.querySelector('#group-image-help').textContent = ['TARJADO', 'GENÉRICO'].includes(formValue('grupo'))
    ? (group?.imagem_local_url ? 'Todos os produtos deste grupo usam a caixinha padrão.' : 'A caixinha padrão deste grupo ainda não foi enviada.') : '';
}

async function loadReferences() {
  if (!state.canManage) return;
  const [manufacturers, groups] = await Promise.all([requestJson('/api/manufacturers'), requestJson('/api/product-groups')]);
  state.manufacturers = manufacturers.items;
  state.groups = groups.items;
  const selected = formValue('fabricante');
  const field = elements.form.elements.namedItem('fabricante');
  field.replaceChildren(new Option('Selecione o fabricante', ''), ...state.manufacturers.map((item) => new Option(item.nome, item.nome)));
  field.value = selected;
  document.querySelector('#manufacturer-existing').replaceChildren(new Option('Novo fabricante', ''),
    ...state.manufacturers.map((item) => new Option(item.nome, String(item.id))));
}

function referenceFeedback(id, message = '', isError = false) {
  const feedback = document.querySelector(id);
  feedback.textContent = message;
  feedback.classList.toggle('error', isError);
}

function renderDefaultImage() {
  const group = state.groups.find((item) => item.nome === document.querySelector('#default-image-group').value);
  const preview = document.querySelector('#default-image-preview');
  preview.replaceChildren();
  if (group?.imagem_local_url) {
    const image = new Image();
    image.alt = `Caixinha padrão de ${group.nome}`;
    image.src = group.imagem_local_url;
    preview.append(image);
  } else preview.textContent = 'Nenhuma caixinha enviada para este grupo.';
}

function bindReferenceEvents() {
  const manufacturerDialog = document.querySelector('#manufacturer-dialog');
  const groupDialog = document.querySelector('#group-images-dialog');
  const existing = document.querySelector('#manufacturer-existing');
  const name = document.querySelector('#manufacturer-name');
  const save = document.querySelector('#save-manufacturer');
  document.querySelector('#manage-manufacturers').addEventListener('click', async () => {
    if (!state.canManage) return;
    try {
      await loadReferences();
      existing.value = '';
      name.value = '';
      save.textContent = 'Cadastrar fabricante';
      referenceFeedback('#manufacturer-feedback');
      manufacturerDialog.showModal();
      name.focus();
    } catch (error) { showToast(error.message, true); }
  });
  document.querySelector('#close-manufacturers').addEventListener('click', () => manufacturerDialog.close());
  existing.addEventListener('change', () => {
    name.value = state.manufacturers.find((item) => String(item.id) === existing.value)?.nome || '';
    save.textContent = existing.value ? 'Salvar fabricante' : 'Cadastrar fabricante';
    referenceFeedback('#manufacturer-feedback');
  });
  document.querySelector('#manufacturer-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!state.canManage) return;
    save.disabled = true;
    try {
      const id = existing.value;
      const result = await requestJson(id ? `/api/manufacturers/${id}` : '/api/manufacturers', {
        method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nome: name.value }),
      });
      await loadReferences();
      setFormValue('fabricante', result.nome);
      manufacturerDialog.close();
      showToast('Fabricante salvo e selecionado.');
      if (id) await loadProducts();
    } catch (error) { referenceFeedback('#manufacturer-feedback', error.message, true); }
    finally { save.disabled = false; }
  });
  document.querySelector('#manage-group-images').addEventListener('click', async () => {
    if (!state.canManage) return;
    try {
      await loadReferences();
      document.querySelector('#group-images-form').reset();
      if (['TARJADO', 'GENÉRICO'].includes(formValue('grupo'))) document.querySelector('#default-image-group').value = formValue('grupo');
      referenceFeedback('#group-images-feedback');
      renderDefaultImage();
      groupDialog.showModal();
    } catch (error) { showToast(error.message, true); }
  });
  document.querySelector('#close-group-images').addEventListener('click', () => groupDialog.close());
  document.querySelector('#default-image-group').addEventListener('change', () => {
    document.querySelector('#default-image-file').value = '';
    referenceFeedback('#group-images-feedback');
    renderDefaultImage();
  });
  document.querySelector('#group-images-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!state.canManage) return;
    const button = document.querySelector('#save-group-image');
    const file = document.querySelector('#default-image-file').files[0];
    if (!file) return;
    if (file.size > 10_000_000) return referenceFeedback('#group-images-feedback', 'A imagem excede o limite de 10 MB.', true);
    button.disabled = true;
    try {
      const data = new FormData();
      data.append('image', file, file.name);
      await requestJson(`/api/product-groups/${encodeURIComponent(document.querySelector('#default-image-group').value)}/image`, { method: 'POST', body: data });
      await loadReferences();
      renderDefaultImage();
      updateGroupHelp();
      previewTypedImage();
      document.querySelector('#default-image-file').value = '';
      referenceFeedback('#group-images-feedback', 'Caixinha salva. Todos os produtos deste grupo já usam esta imagem.');
      await loadProducts();
    } catch (error) { referenceFeedback('#group-images-feedback', error.message, true); }
    finally { button.disabled = false; }
  });
}

function applyPermissions() {
  for (const id of ['new-product-button', 'save-product-button', 'manage-manufacturers', 'manage-group-images']) {
    const button = document.querySelector(`#${id}`);
    button.disabled = !state.canManage;
    button.hidden = !state.canManage;
  }
  elements.deleteButton.disabled = !state.canManage;
  elements.deleteButton.hidden = !state.canManage || state.editingId === null;
  elements.imageFile.disabled = !state.canManage;
  for (const field of elements.form.querySelectorAll('input, select, textarea')) {
    if (field.matches('select, input[type="checkbox"], input[type="file"]')) field.disabled = !state.canManage;
    else field.readOnly = !state.canManage;
  }
  document.querySelector('#catalogue-kicker').textContent = state.canManage ? 'Catálogo de produtos' : 'Produtos para sua campanha';
  document.querySelector('#cancel-dialog-button').textContent = state.canManage ? 'Cancelar' : 'Fechar';
}

async function initialize() {
  // Lock the form before session verification and independently of API loading.
  applyPermissions();
  renderSkeletons();
  try {
    const session = await sessionReady;
    if (!session) {
      elements.grid.replaceChildren();
      elements.resultsKicker.textContent = 'Acesso não confirmado';
      elements.resultsTitle.textContent = 'Entre para consultar os produtos';
      return;
    }
    state.canManage = session.user.role === 'admin';
    applyPermissions();
    bindEvents();
    await Promise.all([loadCategories(), loadProducts(), loadReferences()]);
  } catch (error) {
    showToast(error.message, true);
  }
}

initialize();
