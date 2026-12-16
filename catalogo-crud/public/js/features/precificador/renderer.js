import { getPriceTagPage, PRODUCT_LIMIT, getPriceTagSlots, getUnitOffer, getPriceTagOfferError } from './model.js';
import { contain, textBlock } from '../a4/renderer.js';
import { getDiscountLabel } from '../discount.js';
import { drawStoreFooter, hasStoreInfo } from '../store-footer.js';

const INK = '#17232d';
const headerCrops = new WeakMap();

function headerCrop(image) {
  if (headerCrops.has(image)) return headerCrops.get(image);
  let height = image.naturalHeight * .26;
  try {
    // Find the start of the blank product panel, ignoring lettering and rounded corners.
    const sample = document.createElement('canvas');
    sample.width = 120; sample.height = Math.round(120 * image.naturalHeight / image.naturalWidth);
    const context = sample.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0, sample.width, sample.height);
    const { data } = context.getImageData(0, 0, sample.width, sample.height);
    let run = 0;
    for (let row = Math.round(sample.height * .06); row < sample.height * .36; row++) {
      let white = 0;
      for (let col = 24; col < 96; col++) {
        const offset = (row * sample.width + col) * 4;
        if (data[offset] > 242 && data[offset + 1] > 242 && data[offset + 2] > 242 && data[offset + 3] > 240) white++;
      }
      run = white / 72 >= .96 ? run + 1 : 0;
      if (run === 5) {
        // Include a little of the transition into the white panel.
        height = (row - 2) / sample.height * image.naturalHeight;
        break;
      }
    }
  } catch { /* Preserve the upper campaign strip when pixels cannot be sampled. */ }
  headerCrops.set(image, height);
  return height;
}

function campaignHeader(ctx, image, slot, maxHeight = 148) {
  const sourceHeight = headerCrop(image);
  const scale = Math.min(slot.width / image.naturalWidth, maxHeight / sourceHeight);
  const width = image.naturalWidth * scale, height = sourceHeight * scale;
  if (String(image.currentSrc || image.src || '').includes('--tema-v1--') && slot.width > width) {
    const sourceWidth = image.naturalWidth;
    const cuts = [0, .16, .22, .78, .84, 1].map((ratio) => Math.round(sourceWidth * ratio));
    const expansion = slot.width - width;
    const additions = [0, expansion / 2, 0, expansion / 2, 0];
    let left = slot.x;
    for (let index = 0; index < cuts.length - 1; index++) {
      const segmentWidth = cuts[index + 1] - cuts[index];
      const outputWidth = segmentWidth * scale + additions[index];
      ctx.drawImage(image, cuts[index], 0, segmentWidth, sourceHeight,
        left, slot.y, outputWidth, height);
      left += outputWidth;
    }
    return height;
  }
  const side = (slot.width - width) / 2;
  // Only extend the edge pixels; campaign lettering and logos keep their proportions.
  if (side > 0) {
    ctx.drawImage(image, 0, 0, 1, sourceHeight, slot.x, slot.y, side + 1, height);
    ctx.drawImage(image, image.naturalWidth - 1, 0, 1, sourceHeight,
      slot.x + side + width - 1, slot.y, side + 1, height);
  }
  ctx.drawImage(image, 0, 0, image.naturalWidth, sourceHeight,
    slot.x + side, slot.y, width, height);
  return height;
}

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
  const { backgroundImage, backgroundMode, theme, title, footer, validityText, includeImages, orientation, storeInfo } = options;
  const includeStoreInfo = hasStoreInfo(storeInfo);
  const landscape = orientation !== 'portrait';
  const { x, y, width, height } = slot;
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, width, height); ctx.clip();
  if (backgroundImage && backgroundMode === 'soft') {
    ctx.save(); ctx.globalAlpha = .08;
    contain(ctx, backgroundImage, x, y, width, height); ctx.restore();
  }
  const headerHeight = backgroundImage ? campaignHeader(ctx, backgroundImage, slot, landscape ? 92 : 148) : 0;
  const headingY = y + (backgroundImage ? headerHeight + 9 : 22);
  if (title) textBlock(ctx, title, { x: x + 22, y: headingY, width: width - 44, height: 29 },
    { size: backgroundImage ? 18 : 23, min: 12, weight: 700, color: INK, lines: 1, align: 'center' });
  const contentY = headingY + (title ? backgroundImage ? 30 : 39 : 8);
  const bodyHeight = y + height - (includeStoreInfo ? 160 : validityText ? 78 : 52) - contentY;
  const priceY = landscape ? contentY + Math.max(0, (bodyHeight - 119) / 2)
    : y + height - (includeStoreInfo ? 280 : validityText ? 190 : 173);
  const imageWidth = includeImages && productImage ? landscape ? 85 : 126 : 0;
  const name = entry.label?.trim() || [entry.product.nome, entry.product.subtitulo].filter(Boolean).join(' · ');
  const nameArea = { x: x + 24 + (imageWidth ? imageWidth + 14 : 0), y: contentY,
    width: (landscape ? width * .54 - 40 : width - 48) - (imageWidth ? imageWidth + 14 : 0),
    height: landscape ? bodyHeight : priceY - contentY - 10 };
  if (imageWidth) contain(ctx, productImage, x + 20, contentY, imageWidth, nameArea.height);
  if (textBlock(ctx, name, nameArea, { size: landscape ? imageWidth ? 27 : 32 : imageWidth ? 29 : 35, min: 20, weight: 700,
    color: INK, align: imageWidth ? 'left' : 'center', lines: 4 })) warnings.push(entry.product.id);
  // Keep the price dark on paper even if the selected campaign uses a pale accent.
  const color = backgroundImage && theme.text === '#ffffff' ? theme.fill : INK;
  price(ctx, entry, { x: landscape ? x + width * .54 : x + 24, y: priceY,
    width: landscape ? width * .46 - 24 : width - 48 }, color);
  const footerArea = includeStoreInfo
    ? { x: x + 24, y: y + height - 132, width: width - 48, height: 22 }
    : validityText
      ? { x: x + 24, y: y + height - 76, width: width - 48, height: 27 }
      : { x: x + 24, y: y + height - 48, width: width - 48, height: 34 };
  if (footer && textBlock(ctx, footer, footerArea,
    { size: includeStoreInfo ? 10 : 13, min: 9, weight: 400, color: '#52616e', align: 'center', lines: includeStoreInfo ? 1 : 2 })) warnings.push(entry.product.id);
  if (validityText) textBlock(ctx, validityText, { x: x + 16, y: y + height - (includeStoreInfo ? 104 : 31), width: width - 32, height: 22 },
    { size: 11, min: 9, weight: 500, color: '#52616e', align: 'center', lines: 1 });
  if (includeStoreInfo) drawStoreFooter(ctx, storeInfo,
    { x: x + 24, y: y + height - 78, width: width - 48, height: 68 });
  ctx.restore();
}

export function drawPriceTagPage(ctx, { selection = [], productImages = [], backgroundImage = null,
  theme = { fill: INK, text: '#ffffff' }, title = 'OFERTA', footer = '', backgroundMode = 'bands',
  includeImages = false, placeholders = false, orientation = 'landscape', validityText = '', storeInfo = null } = {}) {
  for (const entry of selection) {
    const error = getPriceTagOfferError(entry);
    if (error) throw new RangeError(error);
  }
  const page = getPriceTagPage(orientation);
  ctx.save(); ctx.setTransform(ctx.canvas.width / page.width, 0, 0, ctx.canvas.height / page.height, 0, 0);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, page.width, page.height);
  const warnings = [];
  for (const slot of getPriceTagSlots(placeholders ? PRODUCT_LIMIT : selection.length, orientation)) {
    if (placeholders) {
      textBlock(ctx, `Precificador ${slot.index + 1}`, { x: slot.x + 20, y: slot.y + slot.height / 2 - 18,
        width: slot.width - 40, height: 40 }, { size: 25, color: '#87939c', align: 'center', lines: 1 });
    } else label(ctx, selection[slot.index], productImages[slot.index], slot,
      { backgroundImage, backgroundMode, theme, title, footer, validityText, includeImages, orientation, storeInfo }, warnings);
    ctx.save(); ctx.setLineDash([5, 5]); ctx.strokeStyle = '#929ba2'; ctx.lineWidth = 1;
    ctx.strokeRect(slot.x, slot.y, slot.width, slot.height); ctx.restore();
  }
  ctx.restore();
  return { warnings: [...new Set(warnings)] };
}
