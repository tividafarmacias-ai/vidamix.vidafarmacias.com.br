import { authFetch } from '../auth-session.js';

const form = document.getElementById('store-settings-form');
const save = document.getElementById('store-settings-save');
const status = document.getElementById('store-settings-status');
const fields = {
  address: document.getElementById('store-address'),
  openingHours: document.getElementById('store-hours'),
  instagram: document.getElementById('store-instagram'),
  facebook: document.getElementById('store-facebook'),
  whatsapp: document.getElementById('store-whatsapp'),
};

function announce(message, error = false) {
  status.textContent = message;
  status.classList.toggle('is-error', error);
}

function setBusy(busy) {
  save.disabled = busy;
  for (const field of Object.values(fields)) field.disabled = busy;
}

function showStore(store = {}) {
  for (const [key, field] of Object.entries(fields)) field.value = store[key] || '';
}

async function request(url, options = {}) {
  const response = await authFetch(url, options);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Não foi possível salvar os dados da loja.');
  return payload;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (save.disabled) return;
  setBusy(true);
  announce('Salvando dados da loja…');
  try {
    const store = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.value]));
    showStore((await request('/api/account/store', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(store),
    })).store);
    announce('Dados da loja salvos. Eles já podem ser usados nos próximos materiais.');
  } catch (error) {
    announce(error.message, true);
  } finally {
    setBusy(false);
  }
});

setBusy(true);
void request('/api/account/store', { headers: { Accept: 'application/json' } })
  .then(({ store }) => { showStore(store); announce('Edite os dados e salve para disponibilizá-los nos editores.'); })
  .catch(error => announce(error.message, true))
  .finally(() => setBusy(false));
