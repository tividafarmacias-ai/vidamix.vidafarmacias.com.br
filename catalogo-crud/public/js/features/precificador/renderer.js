import { getPriceTagPage, DEFAULT_PRICE_TAG_LAYOUT, getPriceTagLayoutCount, getPriceTagSlots,
  normalizePriceTagLayout, getUnitOffer, getPriceTagOfferError } from './model.js';
import { contain, textBlock } from '../a4/renderer.js';
import { getDiscountLabel } from '../discount.js';
import { drawStoreFooter, hasStoreInfo } from '../store-footer.js';

const INK = '#17232d';
const TYPOGRAPHY = Object.freeze({
  one: { title: 30, titleMin: 20, titleHeight: 39, titleGap: 9, nameColumn: .43, priceColumn: .52, name: 44, nameMin: 30, nameLines: 3,
    priceBlock: 170, price: 136, priceCenter: 106, original: 25, originalHeight: 30, discount: 21, discountHeight: 32, discountWidth: 174,
    offerBadge: 24, offerBadgeHeight: 34, offerCopy: 16, offerPrice: 87, offerPanel: 125, pay: 30, take: 47 },
  three: { title: 24, titleMin: 16, titleHeight: 31, titleGap: 7, nameColumn: .48, priceColumn: .36, name: 40, nameMin: 24, nameLines: 3,
    priceBlock: 116, price: 80, priceCenter: 77, original: 19, originalHeight: 23, discount: 15, discountHeight: 24, discountWidth: 130,
    offerBadge: 17, offerBadgeHeight: 25, offerCopy: 12, offerPrice: 65, offerPanel: 96, pay: 22, take: 36 },
  six: { title: 20, titleMin: 14, titleHeight: 27, titleGap: 6, nameColumn: .57, name: 31, nameMin: 19, nameLines: 3,
    priceBlock: 94, price: 66, priceCenter: 62, original: 15, originalHeight: 19, discount: 12, discountHeight: 20, discountWidth: 106,
    offerBadge: 13, offerBadgeHeight: 20, offerCopy: 10, offerPrice: 52, offerPanel: 78, pay: 18, take: 28 },
});

function badge(ctx, label, area, size = 20) {
  ctx.fillStyle = '#bd2034'; ctx.beginPath(); ctx.roundRect(area.x, area.y, area.width, area.height, 7); ctx.fill();
  do {
    ctx.font = `800 ${size}px Poppins, Arial, sans-serif`;
    if (ctx.measureText(label).width <= area.width - 16 || size <= 10) break;
    size--;
  } while (size > 10);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, area.x + area.width / 2, area.y + area.height / 2, area.width - 16);
  ctx.textAlign = 'left';
}

function amount(ctx, price, area, color, size, centerY) {
  const value = `R$ ${price}`;
  do {
    ctx.font = `800 ${size}px Poppins, Arial, sans-serif`;
    if (ctx.measureText(value).width <= area.width || size <= 20) break;
    size--;
  } while (size > 20);
  ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  ctx.fillText(value, area.x + area.width / 2, area.y + centerY, area.width);
  ctx.textAlign = 'left';
}

function price(ctx, entry, area, color, type) {
  const offer = getUnitOffer(entry);
  if (offer) {
    if (entry.bundlePrice) {
      badge(ctx, offer.label, { ...area, height: type.offerBadgeHeight }, type.offerBadge);
      textBlock(ctx, `TOTAL PELAS ${offer.take} UNIDADES`, { ...area, y: area.y + type.offerBadgeHeight + 5, height: 20 },
        { size: type.offerCopy, min: 9, weight: 600, lines: 1, color: INK, align: 'center' });
      amount(ctx, entry.bundlePrice, area, color, type.offerPrice, type.priceCenter + 9);
    } else {
      ctx.fillStyle = '#bd2034'; ctx.beginPath(); ctx.roundRect(area.x, area.y, area.width, type.offerPanel, 10); ctx.fill();
      textBlock(ctx, `PAGUE ${offer.pay}`, { ...area, x: area.x + 10, y: area.y + 9, width: area.width - 20, height: type.offerPanel * .34 },
        { size: type.pay, min: 14, weight: 600, lines: 1, color: '#fff', align: 'center' });
      textBlock(ctx, `LEVE ${offer.take}`, { ...area, x: area.x + 10, y: area.y + type.offerPanel * .4, width: area.width - 20, height: type.offerPanel * .55 },
        { size: type.take, min: 18, weight: 800, lines: 1, color: '#fff', align: 'center' });
    }
    return;
  }
  if (!entry.price) return;
  if (entry.originalPrice) {
    const discount = getDiscountLabel(entry.originalPrice, entry.price);
    const badgeWidth = discount ? Math.min(type.discountWidth, area.width * .46) : 0;
    const originalArea = { ...area, width: area.width - (badgeWidth ? badgeWidth + 10 : 0), height: type.originalHeight };
    const value = `De R$ ${entry.originalPrice}`;
    textBlock(ctx, value, originalArea, { size: type.original, min: 10, weight: 400, color: '#52616e', lines: 1, align: 'center' });
    const width = Math.min(ctx.measureText(value).width, originalArea.width);
    ctx.strokeStyle = '#52616e'; ctx.lineWidth = 1;
    const strikeY = area.y + type.originalHeight * .53;
    ctx.beginPath(); ctx.moveTo(area.x + (originalArea.width - width) / 2, strikeY);
    ctx.lineTo(area.x + (originalArea.width + width) / 2, strikeY); ctx.stroke();
    if (discount) badge(ctx, discount, { x: area.x + area.width - badgeWidth, y: area.y - 2, width: badgeWidth, height: type.discountHeight }, type.discount);
  }
  amount(ctx, entry.price, area, color, type.price, type.priceCenter);
}

function moneyParts(value) {
  const source = String(value || '').trim();
  const separator = Math.max(source.lastIndexOf(','), source.lastIndexOf('.'));
  const wholeSource = separator < 0 ? source : source.slice(0, separator);
  const centsSource = separator < 0 ? '00' : source.slice(separator + 1);
  const digits = wholeSource.replace(/\D/g, '') || '0';
  return { whole: digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.'), cents: (centsSource.replace(/\D/g, '') || '00').padEnd(2, '0').slice(0, 2) };
}

function drawText(ctx, text, x, baseline, font, color = INK, align = 'left') {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, baseline);
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
}

function fullPagePrice(ctx, entry, slot) {
  if (!entry.price) return;
  const { whole, cents } = moneyParts(entry.price);
  const labelX = slot.x + slot.width * .15;
  const mainX = slot.x + slot.width * .30;
  const mainBaseline = slot.y + slot.height * .955;
  const maxValueWidth = slot.width * .68;
  let size = 420;
  let decimalSize, mainWidth, decimalWidth;
  do {
    decimalSize = Math.round(size * .44);
    ctx.font = `800 ${size}px Poppins, Arial, sans-serif`;
    mainWidth = ctx.measureText(whole).width;
    ctx.font = `800 ${decimalSize}px Poppins, Arial, sans-serif`;
    decimalWidth = ctx.measureText(`,${cents}`).width;
    if (mainWidth + decimalWidth + 18 <= maxValueWidth || size <= 80) break;
    size -= 4;
  } while (size > 80);

  const decimalX = mainX + mainWidth + 14;
  const decimalBaseline = mainBaseline - size * .4;
  drawText(ctx, 'Por', labelX, mainBaseline - size * .62, '700 60px Poppins, Arial, sans-serif');
  drawText(ctx, 'R$', labelX, mainBaseline - size * .62 + 66, '700 60px Poppins, Arial, sans-serif');
  drawText(ctx, whole, mainX, mainBaseline, `800 ${size}px Poppins, Arial, sans-serif`);
  drawText(ctx, `,${cents}`, decimalX, decimalBaseline, `800 ${decimalSize}px Poppins, Arial, sans-serif`);
  drawText(ctx, 'cada', decimalX + decimalWidth / 2, decimalBaseline + 78, '700 38px Poppins, Arial, sans-serif', INK, 'center');
}

function fullPageLabel(ctx, entry, slot, { title, footer, validityText }, type, warnings) {
  const productName = entry.label?.trim() || entry.product.nome;
  const x = slot.x + slot.width * .34;
  const width = slot.width * .66;
  const nameY = slot.y + slot.height * .19;
  if (title?.trim() && title.trim().toUpperCase() !== 'OFERTA') {
    textBlock(ctx, title, { x: slot.x + slot.width * .2, y: slot.y + slot.height * .06, width: slot.width * .6, height: 42 },
      { size: 30, min: 18, weight: 700, color: INK, lines: 1, align: 'center' });
  }
  if (textBlock(ctx, productName, { x, y: nameY, width, height: 110 },
    { size: 100, min: 50, weight: 700, color: INK, lines: 1 })) warnings.push(entry.product.id);
  if (entry.product.subtitulo?.trim() && textBlock(ctx, entry.product.subtitulo.trim(),
    { x, y: nameY + 92, width, height: 60 }, { size: 56, min: 32, weight: 400, color: INK, lines: 1 })) warnings.push(entry.product.id);

  const details = [footer.trim(), validityText].filter(Boolean).join(' · ');
  if (details && textBlock(ctx, details, { x: slot.x + slot.width * .2, y: slot.y + slot.height * .345,
    width: slot.width * .62, height: 28 }, { size: 19, min: 12, weight: 500, color: '#52616e', lines: 1, align: 'center' })) warnings.push(entry.product.id);

  if (entry.originalPrice) {
    const old = moneyParts(entry.originalPrice);
    const labelX = slot.x + slot.width * .25;
    const valueX = slot.x + slot.width * .35;
    const baseline = slot.y + slot.height * .48;
    let size = 82;
    const value = `${old.whole},${old.cents}`;
    ctx.font = `800 ${size}px Poppins, Arial, sans-serif`;
    while (ctx.measureText(value).width > slot.width * .47 && size > 42) {
      size -= 2; ctx.font = `800 ${size}px Poppins, Arial, sans-serif`;
    }
    drawText(ctx, 'De', labelX, baseline - 54, '700 56px Poppins, Arial, sans-serif');
    drawText(ctx, 'R$', labelX, baseline, '700 54px Poppins, Arial, sans-serif');
    drawText(ctx, value, valueX, baseline, `800 ${size}px Poppins, Arial, sans-serif`);
    const valueWidth = ctx.measureText(value).width;
    ctx.strokeStyle = INK; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(valueX, baseline - size * .38); ctx.lineTo(valueX + valueWidth, baseline - size * .38); ctx.stroke();
  }

  if (getUnitOffer(entry)) {
    price(ctx, entry, { x: slot.x + slot.width * .16, y: slot.y + slot.height * .56,
      width: slot.width * .68 }, INK, type);
  } else {
    fullPagePrice(ctx, entry, slot);
  }
}

function label(ctx, entry, productImage, slot, options, warnings) {
  const { backgroundImage, theme, title, footer, validityText, includeImages, storeInfo, sheetLayout, contentArea = slot } = options;
  const type = TYPOGRAPHY[sheetLayout] || TYPOGRAPHY.six;
  const includeStoreInfo = hasStoreInfo(storeInfo);
  const { x, y, width, height } = slot;
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, width, height); ctx.clip();
  if (backgroundImage) contain(ctx, backgroundImage, x, y, width, height);
  if (sheetLayout === 'one') {
    fullPageLabel(ctx, entry, slot, { title, footer, validityText }, type, warnings);
    ctx.restore();
    return;
  }
  const area = contentArea;
  const headingY = area.y + Math.max(8, area.height * .025);
  const titleHeight = Math.min(type.titleHeight, area.height * .12);
  if (title) textBlock(ctx, title, { x: area.x + 14, y: headingY, width: area.width - 28, height: titleHeight },
    { size: type.title, min: type.titleMin, weight: 700, color: INK, lines: 1, align: 'center' });
  const contentY = headingY + (title ? titleHeight + type.titleGap : 8);
  const bodyHeight = area.y + area.height - (includeStoreInfo ? Math.min(160, area.height * .2) : validityText ? Math.min(78, area.height * .1) : Math.min(52, area.height * .08)) - contentY;
  const priceBlockHeight = Math.min(type.priceBlock, bodyHeight * .82);
  const priceY = contentY + Math.max(0, (bodyHeight - priceBlockHeight) / 2);
  const imageWidth = includeImages && productImage ? Math.min(85, area.width * .13) : 0;
  const name = entry.label?.trim() || [entry.product.nome, entry.product.subtitulo].filter(Boolean).join(' · ');
  const textWidth = area.width * type.nameColumn;
  const nameArea = { x: area.x + 12 + (imageWidth ? imageWidth + 10 : 0), y: contentY,
    width: textWidth - 24 - (imageWidth ? imageWidth + 10 : 0), height: bodyHeight };
  if (imageWidth) contain(ctx, productImage, area.x + 10, contentY, imageWidth, nameArea.height);
  if (textBlock(ctx, name, nameArea, { size: imageWidth ? type.name - 4 : type.name, min: type.nameMin, weight: 700,
    color: INK, align: imageWidth || sheetLayout === 'one' ? 'left' : 'center', lines: type.nameLines, verticalAlign: 'center' })) warnings.push(entry.product.id);
  const priceWidth = type.priceColumn ? area.width * type.priceColumn : area.width - textWidth - 12;
  price(ctx, entry, { x: area.x + textWidth, y: priceY, width: priceWidth }, INK, type);
  const footerArea = includeStoreInfo
    ? { x: area.x + 12, y: area.y + area.height - Math.min(132, area.height * .17), width: area.width - 24, height: Math.min(22, area.height * .04) }
    : validityText
      ? { x: area.x + 12, y: area.y + area.height - Math.min(76, area.height * .1), width: area.width - 24, height: Math.min(27, area.height * .045) }
      : { x: area.x + 12, y: area.y + area.height - Math.min(48, area.height * .08), width: area.width - 24, height: Math.min(34, area.height * .06) };
  if (footer && textBlock(ctx, footer, footerArea,
    { size: includeStoreInfo ? 10 : 13, min: 9, weight: 400, color: '#52616e', align: 'center', lines: includeStoreInfo ? 1 : 2 })) warnings.push(entry.product.id);
  if (validityText) textBlock(ctx, validityText, { x: area.x + 10, y: area.y + area.height - (includeStoreInfo ? Math.min(104, area.height * .135) : Math.min(31, area.height * .05)), width: area.width - 20, height: Math.min(22, area.height * .04) },
    { size: 11, min: 9, weight: 500, color: '#52616e', align: 'center', lines: 1 });
  if (includeStoreInfo) drawStoreFooter(ctx, storeInfo,
    { x: area.x + 12, y: area.y + area.height - Math.min(78, area.height * .1), width: area.width - 24, height: Math.min(68, area.height * .09) }, theme);
  ctx.restore();
}

export function drawPriceTagPage(ctx, { selection = [], productImages = [], backgroundImage = null,
  theme = { fill: '#084f98', text: '#ffffff' }, title = 'OFERTA', footer = '',
  includeImages = false, placeholders = false, sheetLayout = DEFAULT_PRICE_TAG_LAYOUT, validityText = '', storeInfo = null } = {}) {
  for (const entry of selection) {
    const error = getPriceTagOfferError(entry);
    if (error) throw new RangeError(error);
  }
  sheetLayout = normalizePriceTagLayout(sheetLayout);
  const page = getPriceTagPage();
  ctx.save(); ctx.setTransform(ctx.canvas.width / page.width, 0, 0, ctx.canvas.height / page.height, 0, 0);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, page.width, page.height);
  if (sheetLayout === 'one' && backgroundImage) contain(ctx, backgroundImage, 0, 0, page.width, page.height);
  const warnings = [];
  const slots = getPriceTagSlots(placeholders ? getPriceTagLayoutCount(sheetLayout) : selection.length, sheetLayout);
  for (const slot of slots) {
    if (placeholders) {
      textBlock(ctx, `Precificador ${slot.index + 1}`, { x: slot.x + 20, y: slot.y + slot.height / 2 - 18,
        width: slot.width - 40, height: 40 }, { size: 25, color: '#87939c', align: 'center', lines: 1 });
    } else {
      const contentArea = sheetLayout === 'one' ? slot
        : sheetLayout === 'three'
          ? { x: slot.x + slot.width * .14, y: slot.y + slot.height * .12, width: slot.width * .64, height: slot.height * .76 }
          : { x: slot.x + slot.width * .16, y: slot.y + slot.height * .11, width: slot.width * .76, height: slot.height * .78 };
      label(ctx, selection[slot.index], productImages[slot.index], slot,
        { backgroundImage: sheetLayout === 'one' ? null : backgroundImage, theme, title, footer, validityText, includeImages, sheetLayout,
          contentArea, storeInfo }, warnings);
    }
    if (sheetLayout !== 'one') {
      ctx.save(); ctx.setLineDash([5, 5]); ctx.strokeStyle = '#929ba2'; ctx.lineWidth = 1;
      ctx.strokeRect(slot.x, slot.y, slot.width, slot.height); ctx.restore();
    }
  }
  ctx.restore();
  return { warnings: [...new Set(warnings)] };
}
