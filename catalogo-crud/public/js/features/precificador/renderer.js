import { getPriceTagPage, DEFAULT_PRICE_TAG_LAYOUT, getPriceTagLayoutCount, getPriceTagSlots,
  normalizePriceTagLayout, getUnitOffer, getPriceTagOfferError } from './model.js';
import { contain, textBlock } from '../a4/renderer.js';
import { getDiscountLabel } from '../discount.js';
import { drawStoreFooter, hasStoreInfo } from '../store-footer.js';

const INK = '#17232d';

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

function amount(ctx, price, area, color, size = 89, centerY = 78) {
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

function price(ctx, entry, area, color) {
  const offer = getUnitOffer(entry);
  if (offer) {
    if (entry.bundlePrice) {
      badge(ctx, offer.label, { ...area, height: 32 }, 22);
      textBlock(ctx, `TOTAL PELAS ${offer.take} UNIDADES`, { ...area, y: area.y + 39, height: 20 },
        { size: 13, min: 11, weight: 600, lines: 1, color: INK, align: 'center' });
      amount(ctx, entry.bundlePrice, area, color, 68, 89);
    } else {
      ctx.fillStyle = '#bd2034'; ctx.beginPath(); ctx.roundRect(area.x, area.y, area.width, 116, 10); ctx.fill();
      textBlock(ctx, `PAGUE ${offer.pay}`, { ...area, x: area.x + 10, y: area.y + 13, width: area.width - 20, height: 37 },
        { size: 27, min: 20, weight: 600, lines: 1, color: '#fff', align: 'center' });
      textBlock(ctx, `LEVE ${offer.take}`, { ...area, x: area.x + 10, y: area.y + 53, width: area.width - 20, height: 57 },
        { size: 43, min: 24, weight: 800, lines: 1, color: '#fff', align: 'center' });
    }
    return;
  }
  if (!entry.price) return;
  if (entry.originalPrice) {
    const discount = getDiscountLabel(entry.originalPrice, entry.price);
    const badgeWidth = discount ? Math.min(148, area.width * .46) : 0;
    const originalArea = { ...area, width: area.width - (badgeWidth ? badgeWidth + 10 : 0), height: 27 };
    const value = `De R$ ${entry.originalPrice}`;
    textBlock(ctx, value, originalArea, { size: 21, min: 12, weight: 400, color: '#52616e', lines: 1, align: 'center' });
    const width = Math.min(ctx.measureText(value).width, originalArea.width);
    ctx.strokeStyle = '#52616e'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(area.x + (originalArea.width - width) / 2, area.y + 12);
    ctx.lineTo(area.x + (originalArea.width + width) / 2, area.y + 12); ctx.stroke();
    if (discount) badge(ctx, discount, { x: area.x + area.width - badgeWidth, y: area.y - 2, width: badgeWidth, height: 29 }, 18);
  }
  amount(ctx, entry.price, area, color);
}

function label(ctx, entry, productImage, slot, options, warnings) {
  const { backgroundImage, theme, title, footer, validityText, includeImages, storeInfo, contentArea = slot } = options;
  const includeStoreInfo = hasStoreInfo(storeInfo);
  const { x, y, width, height } = slot;
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, width, height); ctx.clip();
  if (backgroundImage) contain(ctx, backgroundImage, x, y, width, height);
  const area = contentArea;
  const headingY = area.y + Math.max(8, area.height * .025);
  if (title) textBlock(ctx, title, { x: area.x + 14, y: headingY, width: area.width - 28, height: Math.min(29, area.height * .09) },
    { size: 23, min: 12, weight: 700, color: INK, lines: 1, align: 'center' });
  const contentY = headingY + (title ? Math.min(39, area.height * .12) : 8);
  const bodyHeight = area.y + area.height - (includeStoreInfo ? Math.min(160, area.height * .2) : validityText ? Math.min(78, area.height * .1) : Math.min(52, area.height * .08)) - contentY;
  const priceY = contentY + Math.max(0, (bodyHeight - Math.min(119, bodyHeight * .38)) / 2);
  const imageWidth = includeImages && productImage ? Math.min(85, area.width * .13) : 0;
  const name = entry.label?.trim() || [entry.product.nome, entry.product.subtitulo].filter(Boolean).join(' · ');
  const textWidth = area.width * .54;
  const nameArea = { x: area.x + 12 + (imageWidth ? imageWidth + 10 : 0), y: contentY,
    width: textWidth - 24 - (imageWidth ? imageWidth + 10 : 0), height: bodyHeight };
  if (imageWidth) contain(ctx, productImage, area.x + 10, contentY, imageWidth, nameArea.height);
  if (textBlock(ctx, name, nameArea, { size: imageWidth ? 27 : 32, min: 16, weight: 700,
    color: INK, align: imageWidth ? 'left' : 'center', lines: 4 })) warnings.push(entry.product.id);
  price(ctx, entry, { x: area.x + textWidth, y: priceY, width: area.width - textWidth - 12 }, INK);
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
          ? { x: slot.x + slot.width * .15, y: slot.y + slot.height * .13, width: slot.width * .57, height: slot.height * .74 }
          : { x: slot.x + slot.width * .21, y: slot.y + slot.height * .12, width: slot.width * .55, height: slot.height * .76 };
      label(ctx, selection[slot.index], productImages[slot.index], slot,
        { backgroundImage: sheetLayout === 'one' ? null : backgroundImage, theme, title, footer, validityText, includeImages,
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
