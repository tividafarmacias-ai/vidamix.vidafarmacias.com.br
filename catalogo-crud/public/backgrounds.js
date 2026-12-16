import { authFetch } from './js/auth-session.js';

const IMAGE_FIELDS = [
  { key: 'stories', input: '#background-file-stories', name: '#background-file-name-stories', canvas: '#preview-stories', label: 'Stories', width: 1080, height: 1920, minWidth: 600, minHeight: 1000, tolerance: 0.012 },
  { key: 'feed', input: '#background-file-feed', name: '#background-file-name-feed', canvas: '#preview-feed', label: 'Feed', width: 1080, height: 1350, minWidth: 600, minHeight: 750, tolerance: 0.012 },
  { key: 'indoorBackground', input: '#background-file-indoor-background', name: '#background-file-name-indoor-background', canvas: '#preview-indoor-background', label: 'fundo da TV Indoor', width: 1920, height: 1080, minWidth: 800, minHeight: 450, tolerance: 0.025 },
  { key: 'indoorCover', input: '#background-file-indoor-cover', name: '#background-file-name-indoor-cover', canvas: '#preview-indoor-cover', label: 'capa da TV Indoor', width: 1920, height: 1080, minWidth: 800, minHeight: 450, tolerance: 0.025 },
].map((field) => ({
  ...field,
  input: document.querySelector(field.input),
  name: document.querySelector(field.name),
  canvas: document.querySelector(field.canvas),
}));

const elements = {
  form: document.querySelector('#background-form'),
  preview: document.querySelector('#background-import-preview'),
  submit: document.querySelector('#background-submit'),
  formStatus: document.querySelector('#background-form-status'),
  count: document.querySelector('#background-count'),
  listStatus: document.querySelector('#background-list-status'),
  list: document.querySelector('#background-list'),
  toast: document.querySelector('#background-toast'),
  guideOpen: document.querySelector('#background-guide-open'),
  guideModal: document.querySelector('#background-guide-modal'),
  guideClose: document.querySelector('#background-guide-close'),
  guideDone: document.querySelector('#background-guide-done'),
};

let toastTimer;
let previewRequest = 0;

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

async function decodeImage(file) {
  if (typeof createImageBitmap === 'function') {
    const image = await createImageBitmap(file);
    return { image, release: () => image.close?.() };
  }

  const url = URL.createObjectURL(file);
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  try { await image.decode(); }
  catch (error) { URL.revokeObjectURL(url); throw error; }
  return { image, release: () => URL.revokeObjectURL(url) };
}

function validateImageSize(image, field) {
  const ratio = field.width / field.height;
  const imageRatio = image.width / image.height;
  if (image.width < field.minWidth || image.height < field.minHeight
    || Math.abs(imageRatio - ratio) > field.tolerance) {
    throw new Error(`${field.label}: envie uma imagem ${field.width} × ${field.height} (${imageRatio < 1 ? 'vertical' : 'horizontal'}), com pelo menos ${field.minWidth} × ${field.minHeight} px.`);
  }
}

async function renderPreviews() {
  const requestId = ++previewRequest;
  elements.submit.disabled = true;
  elements.preview.hidden = true;
  const missing = IMAGE_FIELDS.filter(({ input }) => !input.files?.[0]);
  if (missing.length) {
    setStatus(elements.formStatus, 'Selecione as quatro imagens para conferir as prévias.');
    return;
  }

  try {
    for (const field of IMAGE_FIELDS) {
      const file = field.input.files[0];
      if (file.size > 20 * 1024 * 1024) throw new Error(`${field.label}: o limite por imagem é 20 MB.`);
      const { image, release } = await decodeImage(file);
      try {
        if (requestId !== previewRequest) return;
        validateImageSize(image, field);
        const context = field.canvas.getContext('2d');
        context.clearRect(0, 0, field.canvas.width, field.canvas.height);
        context.drawImage(image, 0, 0, field.canvas.width, field.canvas.height);
      } finally {
        release();
      }
    }
    if (requestId !== previewRequest) return;
    elements.preview.hidden = false;
    elements.submit.disabled = false;
    setStatus(elements.formStatus, 'Quatro imagens prontas. Confira a capa e os fundos antes de salvar.');
  } catch (error) {
    if (requestId !== previewRequest) return;
    setStatus(elements.formStatus, error.message || 'Não foi possível preparar as prévias. Confira os arquivos.', true);
  }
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
  previews.className = 'background-theme-previews';
  const formats = [
    ['Stories', item.stories_preview_url || item.preview_url, 'story'],
    ['Feed', item.feed_preview_url, 'feed'],
    ['TV Indoor · fundo', item.indoor_preview_url, 'indoor'],
    ['TV Indoor · capa', item.indoor_cover_preview_url, 'indoor-cover'],
  ].filter(([, url]) => url);
  for (const [label, url, className] of formats) {
    const figure = document.createElement('figure');
    figure.className = `background-theme-preview background-theme-preview-${className}`;
    figure.append(makeImage(url, `${item.nome} — ${label}`));
    const caption = document.createElement('figcaption');
    caption.textContent = label;
    figure.append(caption);
    previews.append(figure);
  }

  const content = document.createElement('div');
  content.className = 'background-card-content';
  const title = document.createElement('h3');
  title.textContent = item.nome || 'Tema sem nome';
  const meta = document.createElement('p');
  meta.textContent = 'Stories · Feed · TV Indoor (fundo e capa)';
  const remove = document.createElement('button');
  remove.className = 'background-remove-button';
  remove.type = 'button';
  remove.textContent = 'Remover tema';
  remove.addEventListener('click', () => removeTheme(item));
  content.append(title, meta, remove);
  card.append(previews, content);
  return card;
}

async function loadThemes() {
  elements.list.replaceChildren();
  elements.list.setAttribute('aria-busy', 'true');
  setStatus(elements.listStatus, 'Carregando temas…');
  try {
    const response = await requestJson('/api/background-themes');
    const items = Array.isArray(response.items) ? response.items : [];
    elements.count.textContent = `${items.length} ${items.length === 1 ? 'tema' : 'temas'}`;
    elements.list.replaceChildren(...items.map(renderCard));
    setStatus(elements.listStatus, items.length ? '' : 'Nenhum tema salvo ainda.');
  } catch (error) {
    setStatus(elements.listStatus, error.message, true);
  } finally {
    elements.list.setAttribute('aria-busy', 'false');
  }
}

async function removeTheme(item) {
  if (!window.confirm(`Remover o tema “${item.nome || 'sem nome'}” e todas as imagens?`)) return;
  try {
    await requestJson(`/api/background-themes/${encodeURIComponent(item.arquivo)}`, { method: 'DELETE' });
    showToast('Tema removido.');
    await loadThemes();
  } catch (error) {
    showToast(error.message, true);
  }
}

for (const field of IMAGE_FIELDS) {
  field.input.addEventListener('change', () => {
    field.name.textContent = field.input.files?.[0]?.name || 'Nenhum arquivo escolhido';
    setStatus(elements.formStatus, '');
    void renderPreviews();
  });
}

elements.guideOpen.addEventListener('click', () => elements.guideModal.showModal());
elements.guideClose.addEventListener('click', () => elements.guideModal.close());
elements.guideDone.addEventListener('click', () => elements.guideModal.close());
elements.guideModal.addEventListener('click', (event) => {
  if (event.target === elements.guideModal) elements.guideModal.close();
});

elements.form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (elements.submit.disabled || IMAGE_FIELDS.some(({ input }) => !input.files?.[0])) {
    setStatus(elements.formStatus, 'Selecione e confira as quatro imagens antes de salvar.', true);
    return;
  }
  elements.submit.disabled = true;
  setStatus(elements.formStatus, 'Salvando Stories, Feed e as duas imagens da TV Indoor…');
  try {
    await requestJson('/api/background-themes', { method: 'POST', body: new FormData(elements.form) });
    elements.form.reset();
    for (const field of IMAGE_FIELDS) field.name.textContent = 'Nenhum arquivo escolhido';
    elements.preview.hidden = true;
    previewRequest++;
    setStatus(elements.formStatus, 'Tema salvo e disponível nos formatos compatíveis.');
    showToast('Tema salvo para Stories, Feed e TV Indoor.');
    await loadThemes();
  } catch (error) {
    setStatus(elements.formStatus, error.message, true);
  } finally {
    elements.submit.disabled = true;
  }
});

void loadThemes();
