import { authFetch } from './js/auth-session.js';

const FORMATS = Object.freeze({
  stories: {
    label: 'Stories',
    endpoint: '/api/story-backgrounds',
    upload: '/api/backgrounds/stories',
    fileLabel: 'Imagem vertical de Stories',
    help: 'Cadastre somente o background vertical de Stories. Este arquivo não depende do Feed ou da TV Indoor.',
  },
  feed: {
    label: 'Feed',
    endpoint: '/api/feed-backgrounds',
    upload: '/api/backgrounds/feed',
    fileLabel: 'Imagem vertical de Feed',
    help: 'Cadastre somente o background 4:5 de Feed. Este arquivo não depende de Stories ou da TV Indoor.',
  },
  'indoor-h': {
    label: 'TV Indoor',
    libraryLabel: 'Biblioteca da TV Indoor',
    endpoint: '/api/indoor-backgrounds',
    upload: '/api/backgrounds/indoor-h',
    uploadTitle: 'Adicionar background',
    submitLabel: 'Adicionar background',
    itemLabel: 'background',
    itemPlural: 'backgrounds',
    fileLabel: 'Imagem do fundo das ofertas',
    help: 'Cadastre o fundo das ofertas e a capa de abertura da TV Indoor. Este formato é independente de Stories e Feed.',
  },
  precificador: {
    label: 'Precificador',
    libraryLabel: 'Biblioteca de temas de Precificador',
    endpoint: '/api/precificador-backgrounds',
    upload: '/api/backgrounds/precificador',
    uploadTitle: 'Adicionar tema de Precificador',
    submitLabel: 'Adicionar tema',
    itemLabel: 'tema',
    itemPlural: 'temas',
    fileLabel: 'Imagens do tema de Precificador',
    help: 'Dê um nome ao tema e importe as três artes: uma folha inteira, três etiquetas por folha e seis etiquetas por folha. Precificadores usam sempre A4 paisagem.',
  },
});

const PRICE_TAG_LAYOUTS = Object.freeze([
  { id: 'one', caption: '1 por folha', fileName: 'um por folha.png' },
  { id: 'three', caption: '3 por folha', fileName: 'tres por folha.png' },
  { id: 'six', caption: '6 por folha', fileName: 'seis por folha.png' },
]);

const EXTENSION_BY_CONTENT_TYPE = Object.freeze({
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
});
const CONTENT_TYPE_BY_EXTENSION = Object.freeze({
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
});

const elements = {
  tabs: [...document.querySelectorAll('[data-format]')],
  panel: document.querySelector('#background-panel'),
  form: document.querySelector('#background-form'),
  formatBadge: document.querySelector('#background-format-badge'),
  uploadTitle: document.querySelector('#upload-title'),
  uploadHelp: document.querySelector('#upload-help'),
  name: document.querySelector('#background-name'),
  nameLabel: document.querySelector('#background-name-label'),
  fileLabel: document.querySelector('#background-file-label'),
  file: document.querySelector('#background-file'),
  fileName: document.querySelector('#background-file-name'),
  wallpaperField: document.querySelector('#wallpaper-field'),
  wallpaperFile: document.querySelector('#wallpaper-file'),
  wallpaperFileName: document.querySelector('#wallpaper-file-name'),
  indoorNote: document.querySelector('#indoor-note'),
  precificadorFields: document.querySelector('#precificador-files'),
  precificadorNote: document.querySelector('#precificador-note'),
  precificadorFiles: Object.fromEntries(PRICE_TAG_LAYOUTS.map(({ id }) => [id, document.querySelector(`#${id}-file`)])),
  precificadorFileNames: Object.fromEntries(PRICE_TAG_LAYOUTS.map(({ id }) => [id, document.querySelector(`#${id}-file-name`)])),
  submit: document.querySelector('#background-submit'),
  formStatus: document.querySelector('#background-form-status'),
  libraryTitle: document.querySelector('#library-title'),
  count: document.querySelector('#background-count'),
  listStatus: document.querySelector('#background-list-status'),
  list: document.querySelector('#background-list'),
  toast: document.querySelector('#background-toast'),
  guideOpen: document.querySelector('#background-guide-open'),
  guideModal: document.querySelector('#background-guide-modal'),
  guideClose: document.querySelector('#background-guide-close'),
  guideDone: document.querySelector('#background-guide-done'),
};

let currentFormat = 'stories';
let toastTimer;
let listRequest = 0;

function setStatus(element, message, error = false) {
  element.textContent = message;
  element.classList.toggle('is-error', error);
}

function showToast(message, error = false) {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.hidden = false;
  elements.toast.classList.toggle('is-error', error);
  toastTimer = setTimeout(() => { elements.toast.hidden = true; }, 3500);
}

async function requestJson(url, options) {
  const response = await authFetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Não foi possível concluir a operação.');
  return data;
}

function setSelectedFileName(input, output, emptyText = 'Nenhum arquivo escolhido') {
  output.textContent = input.files?.[0]?.name || emptyText;
}

function setUploadFile(formData, fieldName, input, baseName) {
  const file = input.files?.[0];
  if (!file) {
    formData.delete(fieldName);
    return;
  }

  const contentType = String(file.type || '').toLowerCase();
  const extensionFromType = EXTENSION_BY_CONTENT_TYPE[contentType];
  if (contentType && contentType !== 'application/octet-stream' && !extensionFromType) return;

  const extensionFromName = String(file.name || '').match(/\.([^.]+)$/)?.[1]?.toLowerCase();
  const extension = extensionFromType || (CONTENT_TYPE_BY_EXTENSION[extensionFromName] ? extensionFromName : '');
  if (!extension) return;

  const normalizedType = contentType === 'application/octet-stream' || !contentType
    ? CONTENT_TYPE_BY_EXTENSION[extension]
    : contentType === 'image/jpg' ? 'image/jpeg' : contentType;
  const uploadFile = contentType === normalizedType ? file : new Blob([file], { type: normalizedType });
  formData.set(fieldName, uploadFile, `${baseName}.${extension}`);
}

function updateFormat(format) {
  if (!FORMATS[format]) return;
  currentFormat = format;
  const config = FORMATS[format];
  elements.tabs.forEach((tab) => {
    const selected = tab.dataset.format === format;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  });
  const selectedTab = elements.tabs.find((tab) => tab.dataset.format === format);
  elements.panel.setAttribute('aria-labelledby', selectedTab.id);
  elements.formatBadge.textContent = config.label;
  elements.uploadTitle.textContent = config.uploadTitle || 'Adicionar background';
  elements.submit.textContent = config.submitLabel || 'Adicionar background';
  elements.uploadHelp.textContent = config.help;
  elements.libraryTitle.textContent = config.libraryLabel || `Biblioteca de ${config.label}`;
  elements.fileLabel.textContent = config.fileLabel;
  const indoor = format === 'indoor-h';
  const precificador = format === 'precificador';
  elements.nameLabel.replaceChildren(document.createTextNode(precificador ? 'Nome do tema' : 'Nome deste background '));
  if (!precificador) {
    const optional = document.createElement('small'); optional.textContent = '(opcional)'; elements.nameLabel.append(optional);
  }
  elements.name.required = precificador;
  elements.file.closest('.background-file-field').hidden = precificador;
  elements.file.required = !precificador;
  elements.wallpaperField.hidden = !indoor;
  elements.indoorNote.hidden = !indoor;
  elements.precificadorFields.hidden = !precificador;
  elements.precificadorNote.hidden = !precificador;
  elements.wallpaperFile.required = indoor;
  Object.values(elements.precificadorFiles).forEach(input => { input.required = precificador; });
  elements.form.reset();
  elements.fileName.textContent = 'Nenhum arquivo escolhido';
  elements.wallpaperFileName.textContent = 'Nenhum arquivo escolhido';
  PRICE_TAG_LAYOUTS.forEach(({ id, fileName }) => { elements.precificadorFileNames[id].textContent = `Selecione a imagem “${fileName}”`; });
  setStatus(elements.formStatus, '');
  void loadBackgrounds();
}

function makeImage(url, alt) {
  const image = document.createElement('img');
  image.src = url;
  image.alt = alt;
  image.loading = 'lazy';
  image.addEventListener('error', () => image.replaceWith(document.createTextNode('Prévia indisponível')));
  return image;
}

function renderCard(item) {
  const card = document.createElement('article');
  card.className = 'background-card';

  const previews = document.createElement('div');
  previews.className = `background-previews${item.wallpaper_url ? ' has-wallpaper' : ''}${currentFormat === 'precificador' ? ' has-price-tag-layouts' : ''}`;
  if (currentFormat === 'precificador') {
    for (const layout of PRICE_TAG_LAYOUTS) {
      const asset = item.layouts?.[layout.id];
      const preview = document.createElement('figure');
      preview.className = 'background-preview is-price-tag-theme';
      preview.append(asset ? makeImage(asset.thumbnail_url || asset.url, `${item.nome} — ${layout.caption}`)
        : document.createTextNode('Prévia indisponível'));
      const caption = document.createElement('figcaption'); caption.textContent = layout.caption;
      preview.append(caption); previews.append(preview);
    }
  } else {
    const primary = document.createElement('figure');
    primary.className = 'background-preview';
    primary.append(makeImage(item.thumbnail_url || item.url, `${item.nome} — background`));
    const primaryCaption = document.createElement('figcaption');
    primaryCaption.textContent = currentFormat === 'indoor-h' ? 'Fundo das ofertas' : 'Background';
    primary.append(primaryCaption);
    previews.append(primary);

    if (item.wallpaper_url) {
      const wallpaper = document.createElement('figure');
      wallpaper.className = 'background-preview';
      wallpaper.append(makeImage(item.wallpaper_thumbnail_url || item.wallpaper_url, `${item.nome} — capa de abertura`));
      const wallpaperCaption = document.createElement('figcaption');
      wallpaperCaption.textContent = 'Capa de abertura';
      wallpaper.append(wallpaperCaption);
      previews.append(wallpaper);
    }
  }

  const content = document.createElement('div');
  content.className = 'background-card-content';
  const title = document.createElement('h3');
  title.textContent = item.nome || 'Background sem nome';
  const meta = document.createElement('p');
  meta.textContent = item.wallpaper_url ? 'Fundo e capa cadastrados neste formato'
    : currentFormat === 'precificador' ? 'Três imagens do tema · A4 paisagem' : 'Um background cadastrado neste formato';
  const remove = document.createElement('button');
  remove.className = 'background-remove-button';
  remove.type = 'button';
  remove.textContent = 'Remover deste formato';
  remove.addEventListener('click', () => removeBackground(item));
  content.append(title, meta, remove);
  card.append(previews, content);
  return card;
}

async function loadBackgrounds() {
  const format = currentFormat;
  const requestId = ++listRequest;
  elements.list.replaceChildren();
  elements.list.setAttribute('aria-busy', 'true');
  setStatus(elements.listStatus, `Carregando ${FORMATS[format].itemPlural || 'backgrounds'} de ${FORMATS[format].label}…`);
  try {
    const response = await requestJson(FORMATS[format].endpoint);
    if (requestId !== listRequest) return;
    const items = Array.isArray(response.items) ? response.items : [];
    elements.count.textContent = `${items.length} ${items.length === 1 ? 'item' : 'itens'}`;
    elements.list.replaceChildren(...items.map(renderCard));
    setStatus(elements.listStatus, items.length ? '' : `Ainda não há ${FORMATS[format].itemPlural || 'backgrounds'} cadastrados para ${FORMATS[format].label}.`);
  } catch (error) {
    if (requestId === listRequest) setStatus(elements.listStatus, error.message, true);
  } finally {
    if (requestId === listRequest) elements.list.setAttribute('aria-busy', 'false');
  }
}

async function removeBackground(item) {
  const format = currentFormat;
  const itemName = item.nome || 'este background';
  const suffix = item.wallpaper_url ? ' e a capa de abertura' : '';
  const itemLabel = FORMATS[format].itemLabel || 'background';
  const removeLabel = `${itemLabel[0].toLocaleUpperCase('pt-BR')}${itemLabel.slice(1)}`;
  if (!window.confirm(`Remover ${itemLabel} “${itemName}” de ${FORMATS[format].label}${suffix}?`)) return;
  try {
    await requestJson(`/api/backgrounds/${format}/${encodeURIComponent(item.id || item.arquivo)}`, { method: 'DELETE' });
    showToast(`${removeLabel} removido de ${FORMATS[format].label}.`);
    await loadBackgrounds();
  } catch (error) {
    showToast(error.message, true);
  }
}

elements.tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => updateFormat(tab.dataset.format));
  tab.addEventListener('keydown', (event) => {
    const nextIndex = event.key === 'ArrowRight' ? (index + 1) % elements.tabs.length
      : event.key === 'ArrowLeft' ? (index - 1 + elements.tabs.length) % elements.tabs.length
        : event.key === 'Home' ? 0 : event.key === 'End' ? elements.tabs.length - 1 : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    elements.tabs[nextIndex].focus();
    updateFormat(elements.tabs[nextIndex].dataset.format);
  });
});

elements.file.addEventListener('change', () => setSelectedFileName(elements.file, elements.fileName));
elements.wallpaperFile.addEventListener('change', () => setSelectedFileName(elements.wallpaperFile, elements.wallpaperFileName));
PRICE_TAG_LAYOUTS.forEach(({ id, fileName }) => elements.precificadorFiles[id].addEventListener('change', () =>
  setSelectedFileName(elements.precificadorFiles[id], elements.precificadorFileNames[id], `Selecione a imagem “${fileName}”`)));
elements.guideOpen.addEventListener('click', () => elements.guideModal.showModal());
elements.guideClose.addEventListener('click', () => elements.guideModal.close());
elements.guideDone.addEventListener('click', () => elements.guideModal.close());
elements.guideModal.addEventListener('click', (event) => {
  if (event.target === elements.guideModal) elements.guideModal.close();
});

elements.form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const indoor = currentFormat === 'indoor-h';
  const precificador = currentFormat === 'precificador';
  if (precificador && !elements.name.value.trim()) {
    setStatus(elements.formStatus, 'Dê um nome ao tema antes de importar as três imagens.', true);
    elements.name.focus();
    return;
  }
  if ((precificador && PRICE_TAG_LAYOUTS.some(({ id }) => !elements.precificadorFiles[id].files?.length))
    || (!precificador && !elements.file.files?.length) || (indoor && !elements.wallpaperFile.files?.length)) {
    setStatus(elements.formStatus, indoor
      ? 'Selecione o fundo e a capa da TV Indoor.'
      : precificador ? 'Selecione as três imagens: 1, 3 e 6 precificadores por folha.'
        : `Selecione uma imagem de ${FORMATS[currentFormat].label} para continuar.`, true);
    return;
  }

  const format = currentFormat;
  elements.submit.disabled = true;
  setStatus(elements.formStatus, `Enviando ${FORMATS[format].itemLabel || 'background'} de ${FORMATS[format].label}…`);
  try {
    const formData = new FormData(elements.form);
    if (precificador) {
      PRICE_TAG_LAYOUTS.forEach(({ id }) => setUploadFile(formData, id, elements.precificadorFiles[id], `tema-${id}`));
    } else {
      setUploadFile(formData, 'background', elements.file, 'background');
      setUploadFile(formData, 'wallpaper', elements.wallpaperFile, 'wallpaper');
    }
    await requestJson(FORMATS[format].upload, { method: 'POST', body: formData });
    elements.form.reset();
    elements.fileName.textContent = 'Nenhum arquivo escolhido';
    elements.wallpaperFileName.textContent = 'Nenhum arquivo escolhido';
    PRICE_TAG_LAYOUTS.forEach(({ id, fileName }) => { elements.precificadorFileNames[id].textContent = `Selecione a imagem “${fileName}”`; });
    const itemLabel = FORMATS[format].itemLabel || 'background';
    const capitalizedItem = `${itemLabel[0].toLocaleUpperCase('pt-BR')}${itemLabel.slice(1)}`;
    setStatus(elements.formStatus, `${capitalizedItem} adicionado à biblioteca de ${FORMATS[format].label}.`);
    showToast(`${capitalizedItem} adicionado a ${FORMATS[format].label}.`);
    if (format === currentFormat) await loadBackgrounds();
  } catch (error) {
    setStatus(elements.formStatus, error.message, true);
  } finally {
    elements.submit.disabled = false;
  }
});

updateFormat(currentFormat);
