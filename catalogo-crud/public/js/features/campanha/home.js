import { authFetch } from '../../auth-session.js';

const byId = id => document.getElementById(`home-${id}`);
let campaign = null;

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
function thumbnail(url) {
  const image = node('img');
  image.src = `${url}${url.includes('?') ? '&' : '?'}variant=thumb`;
  image.alt = '';
  image.loading = 'eager';
  image.decoding = 'async';
  image.addEventListener('error', () => { image.hidden = true; });
  return image;
}
function showCampaign() {
  const [month, year] = campaign.month.split('/');
  const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(new Date(`${year}-${month}-01T12:00:00Z`));
  byId('hero').classList.add('has-campaign');
  byId('hero-chip').textContent = `CAMPANHA DO MÊS · ${campaign.month}`;
  document.getElementById('hero-title').replaceChildren(
    node('span', 'hero-title-line', 'A campanha do mês.'),
    node('span', 'hero-title-line hero-title-accent', 'Sua próxima criação.'),
  );
  byId('hero-description').textContent = `As ofertas de ${monthName} já estão aqui. Dê o seu toque aos produtos da campanha e transforme a campanha em novas artes para a sua loja.`;
  byId('campaign-action').hidden = false;
  byId('campaign-cover').hidden = false;
  byId('campaign-month').textContent = monthName;
  byId('campaign-year').textContent = year;
  byId('campaign-count').textContent = `${campaign.items.length} ${campaign.items.length === 1 ? 'oferta' : 'ofertas'}`;
  byId('campaign-products').replaceChildren(...campaign.items.filter(item => item.imageUrl).slice(0, 3).map(item => thumbnail(item.imageUrl)));
  byId('campanha-status').textContent = '';
  byId('campanha-status').hidden = true;
}
async function loadCampaign() {
  byId('campanha-retry').hidden = true;
  byId('campanha-status').textContent = 'Carregando campanha vigente…';
  try {
    const response = await authFetch('/api/campanhas/active', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error();
    ({ campaign } = await response.json());
    if (!campaign) {
      byId('campanha-status').textContent = 'Nenhuma campanha vigente neste mês. As ofertas aparecerão aqui quando uma campanha estiver disponível.';
      return;
    }
    showCampaign();
  } catch {
    byId('campanha-status').textContent = 'Não foi possível carregar a campanha. Tente novamente.';
    byId('campanha-retry').hidden = false;
  }
}
byId('campanha-retry').addEventListener('click', () => void loadCampaign());
void loadCampaign();
