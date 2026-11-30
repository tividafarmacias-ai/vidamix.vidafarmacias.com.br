import { bindPriceInput } from '../stories/price-input.js';
import { getDiscountLabel } from '../discount.js';
import { normalizePriceTagOffer, getUnitOffer, getPriceTagOfferError } from './model.js';

export function createOfferControls(entry, prices, onChange) {
  Object.assign(entry, normalizePriceTagOffer(entry));
  const node = document.createElement('div'); node.className = 'precificador-offer';
  const label = document.createElement('label'); label.className = 'a4-field'; label.textContent = 'Tipo de oferta';
  const select = document.createElement('select'); select.dataset.offerType = '';
  select.setAttribute('aria-label', `Tipo de oferta de ${entry.product.nome}`);
  for (const [value, text] of [['price', 'Preço / De e Por'], ['units', 'Unidades na oferta']]) {
    const option = document.createElement('option'); option.value = value; option.textContent = text; select.append(option);
  }
  select.value = entry.offerType; label.append(select); node.append(label);
  const units = document.createElement('div'); units.className = 'precificador-units';
  const quantities = document.createElement('div'); quantities.className = 'a4-prices';
  const inputs = [];
  for (const [field, title] of [['payQuantity', 'Pague'], ['takeQuantity', 'Leve']]) {
    const host = document.createElement('label'); host.className = 'a4-price'; host.textContent = title;
    const input = document.createElement('input'); input.type = 'number'; input.inputMode = 'numeric';
    input.min = '1'; input.max = '99'; input.step = '1'; input.required = true;
    input.value = entry[field]; input.dataset.quantityField = field;
    input.setAttribute('aria-label', `${title} quantas unidades de ${entry.product.nome}`);
    input.addEventListener('input', () => { entry[field] = input.value; refresh(); onChange(); });
    inputs.push(input); host.append(input); quantities.append(host);
  }
  const total = document.createElement('label'); total.className = 'a4-field'; total.textContent = 'Total da oferta (R$) · opcional';
  const value = document.createElement('input'); value.type = 'text'; value.inputMode = 'numeric'; value.maxLength = 16;
  value.placeholder = '0,00'; value.value = entry.bundlePrice; value.dataset.bundlePrice = '';
  value.setAttribute('aria-label', `Total da oferta de ${entry.product.nome}`);
  bindPriceInput(value, price => { if (price !== entry.bundlePrice) { entry.bundlePrice = price; onChange(); } });
  total.append(value);
  const help = document.createElement('p'); help.className = 'a4-help';
  help.textContent = 'O total é o valor a pagar por todas as unidades levadas. Sem valor, a etiqueta mostra apenas Pague / Leve.';
  units.append(quantities, total, help);
  const feedback = document.createElement('p'); feedback.className = 'a4-help precificador-offer-feedback';
  feedback.id = `precificador-offer-feedback-${entry.product.id}`; feedback.setAttribute('role', 'status');
  for (const input of inputs) input.setAttribute('aria-describedby', feedback.id);
  node.append(units, feedback);
  select.addEventListener('change', () => { entry.offerType = select.value; refresh(); onChange(); });
  function refresh() {
    const isUnits = entry.offerType === 'units';
    prices.hidden = isUnits; units.hidden = !isUnits;
    const error = getPriceTagOfferError(entry);
    for (const input of inputs) { input.setCustomValidity(isUnits ? error : ''); input.setAttribute('aria-invalid', String(Boolean(error))); }
    const offer = getUnitOffer(entry);
    const discount = getDiscountLabel(entry.originalPrice, entry.price);
    feedback.textContent = error || (isUnits ? offer.label : discount ? `Desconto automático: ${discount}` : 'Preencha De e Por para exibir o percentual de desconto.');
    feedback.classList.toggle('is-error', Boolean(error));
  }
  refresh();
  return { node, refresh };
}
