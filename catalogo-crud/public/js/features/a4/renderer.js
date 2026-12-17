import { PAGE, CONTENT, getLayoutSlots } from './model.js';
import { drawStoreFooter, hasStoreInfo } from '../store-footer.js';

const INK = '#17334b';
const MUTED = '#52616e';
const HEADER_ZOOM = 1.06;
const THEME_HEADER_HEIGHT = 225;
const THEME_HEADER_SOURCE_RATIO = 0.265;
const THEME_HEADER_CORRIDORS = [0.16, 0.22, 0.78, 0.84];
const THEME_FOOTER_HEIGHT = 24;
const LEGACY_FOOTER_HEIGHT = 180;

function isGeneratedThemeBackground(image) {
  return String(image?.currentSrc || image?.src || '').includes('--tema-v1--');
}

function drawCompactThemeHeader(ctx, image, x, y, width, height) {
  const sourceWidth = image.naturalWidth;
  const sourceHeight = Math.min(image.naturalHeight, Math.round(image.naturalHeight * THEME_HEADER_SOURCE_RATIO));
  const scale = height / sourceHeight;
  const baseWidth = sourceWidth * scale;
  const expansion = Math.max(0, width - baseWidth);
  const points = [0, ...THEME_HEADER_CORRIDORS.map(ratio => Math.round(sourceWidth * ratio)), sourceWidth];
  let destinationX = x;
  for (let index = 0; index < points.length - 1; index++) {
    const segmentWidth = points[index + 1] - points[index];
    const addedWidth = index === 1 || index === 3 ? expansion / 2 : 0;
    const outputWidth = segmentWidth * scale + addedWidth;
    ctx.drawImage(image, points[index], 0, segmentWidth, sourceHeight,
      destinationX, y, outputWidth, height);
    destinationX += outputWidth;
  }
}

function rounded(ctx, x, y, width, height, radius, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, Math.min(radius, width / 2, height / 2));
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
}

export function contain(ctx, image, x, y, width, height) {
  if (!image || width <= 0 || height <= 0) return;
  const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
  const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
  ctx.drawImage(image, x + (width - w) / 2, y + (height - h) / 2, w, h);
}

function wrap(ctx, value, width) {
  const lines = [];
  let line = '';
  for (const word of String(value).trim().split(/\s+/)) {
    if (ctx.measureText(word).width > width) {
      if (line) { lines.push(line); line = ''; }
      for (const char of word) {
        if (line && ctx.measureText(line + char).width > width) { lines.push(line); line = ''; }
        line += char;
      }
    } else if (line && ctx.measureText(line + ' ' + word).width > width) {
      lines.push(line); line = word;
    } else line += (line ? ' ' : '') + word;
  }
  if (line) lines.push(line);
  return lines;
}

export function textBlock(ctx, value, area, { size = 20, min = 14, weight = 600, color = INK, align = 'left', lines = 3, verticalAlign = 'top' } = {}) {
  let fitted;
  let fontSize = size;
  do {
    ctx.font = `${weight} ${fontSize}px Poppins, Arial, sans-serif`;
    fitted = wrap(ctx, value, area.width);
    if (fitted.length <= lines && fitted.length * fontSize * 1.23 <= area.height) break;
    fontSize -= 1;
  } while (fontSize >= min);
  fontSize = Math.max(min, fontSize);
  ctx.font = `${weight} ${fontSize}px Poppins, Arial, sans-serif`;
  fitted = wrap(ctx, value, area.width);
  const maxLines = Math.max(1, Math.min(lines, Math.floor(area.height / (fontSize * 1.23))));
  const overflow = fitted.length > maxLines;
  fitted = fitted.slice(0, maxLines);
  if (overflow) {
    let last = fitted.at(-1);
    while (last && ctx.measureText(last + '…').width > area.width) last = last.slice(0, -1);
    fitted[fitted.length - 1] = last + '…';
  }
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  const x = align === 'center' ? area.x + area.width / 2 : area.x;
  let textY = area.y;
  if (verticalAlign === 'center' && fitted.length) {
    ctx.textBaseline = 'alphabetic';
    const ascent = ctx.measureText(fitted[0]).actualBoundingBoxAscent;
    const descent = ctx.measureText(fitted.at(-1)).actualBoundingBoxDescent;
    const inkHeight = ascent + descent + (fitted.length - 1) * fontSize * 1.23;
    textY += (area.height - inkHeight) / 2 + ascent;
  }
  fitted.forEach((line, index) => ctx.fillText(line, x, textY + index * fontSize * 1.23));
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  return overflow;
}

function money(ctx, entry, box, theme, large = false) {
  if (!entry.price) return;
  // Reserve the original-price line so both offer types share badge height.
  const originalHeight = Math.min(21, box.height * .31);
  if (entry.originalPrice) {
    textBlock(ctx, `De R$ ${entry.originalPrice}`, { ...box, height: originalHeight },
      { size: originalHeight * .78, min: 11, weight: 400, lines: 1, color: MUTED });
    const textWidth = Math.min(box.width, ctx.measureText(`De R$ ${entry.originalPrice}`).width);
    ctx.strokeStyle = MUTED; ctx.lineWidth = .8;
    ctx.beginPath(); ctx.moveTo(box.x, box.y + originalHeight * .45);
    ctx.lineTo(box.x + textWidth, box.y + originalHeight * .45); ctx.stroke();
  }
  const priceY = box.y + originalHeight;
  const value = `R$ ${entry.price}`;
  const paddingX = large ? 14 : 8;
  let size = Math.min(large ? 46 : 32, (box.height - originalHeight - 7) / 1.23);
  do {
    ctx.font = `800 ${size}px Poppins, Arial, sans-serif`;
    if (ctx.measureText(value).width <= box.width - paddingX * 2 || size <= 8) break;
    size -= 1;
  } while (size > 0);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const metrics = ctx.measureText(value);
  const textWidth = Math.min(metrics.width, box.width - paddingX * 2);
  const badgeWidth = textWidth + paddingX * 2;
  rounded(ctx, box.x, priceY, badgeWidth, box.height - originalHeight, 7, theme.fill);
  ctx.fillStyle = theme.text;
  const baselineY = priceY + (box.height - originalHeight) / 2
    + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
  // Prices must always be complete, even when the input has many digits.
  ctx.fillText(value, box.x + badgeWidth / 2, baselineY, textWidth);
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
}

function productCard(ctx, entry, image, slot, theme, layout, warnings) {
  const { x, y, width: w, height: h, index, featured } = slot;
  const horizontal = slot.horizontal;
  const pad = Math.min(18, h * .09);
  // Translucency applies only to the card surface; products and prices stay opaque.
  const glass = ctx.createLinearGradient(0, y, 0, y + h);
  glass.addColorStop(0, 'rgba(255, 255, 255, 0.90)');
  glass.addColorStop(1, 'rgba(255, 255, 255, 0.76)');
  rounded(ctx, x, y, w, h, layout === 'faixas' ? 5 : 12, glass, featured ? theme.fill : 'rgba(161, 184, 203, 0.45)');
  if (featured || layout === 'faixas') {
    ctx.save(); ctx.globalAlpha = featured ? .07 : index % 4 < 2 ? .035 : .085;
    rounded(ctx, x, y, w, h, 10, theme.fill); ctx.restore();
  }
  if (featured) {
    const badgeLabel = layout === 'dupla' ? 'SELEÇÃO ESPECIAL' : 'EM DESTAQUE';
    ctx.font = '700 13px Poppins, Arial, sans-serif';
    const badgeWidth = Math.min(ctx.measureText(badgeLabel).width + 16, w - pad * 2);
    rounded(ctx, x + pad, y + pad, badgeWidth, 25, 5, theme.fill);
    textBlock(ctx, badgeLabel,
      { x: x + pad + 8, y: y + pad, width: badgeWidth - 16, height: 25 },
      { size: 13, min: 10, weight: 700, color: theme.text, lines: 1, align: 'center', verticalAlign: 'center' });
  }
  const head = featured ? 38 : 0;
  const inner = { x: x + pad, y: y + pad + head, width: w - pad * 2, height: h - pad * 2 - head };
  const name = entry.label?.trim() || [entry.product.nome, entry.product.subtitulo].filter(Boolean).join(' · ');
  if (featured) {
    // Give the image the full available height, with title and price stacked beside it.
    const imageWidth = inner.width * .40;
    contain(ctx, image, inner.x, inner.y, imageWidth, inner.height);
    const columnGap = layout === 'dupla' ? 14 : 24;
    const details = { x: inner.x + imageWidth + columnGap, width: inner.width - imageWidth - columnGap };
    const nameHeight = Math.min(78, inner.height * .45);
    const priceHeight = entry.price ? Math.min(86, inner.height * .48) : 0;
    const gap = entry.price ? 8 : 0;
    const detailsY = inner.y + (inner.height - nameHeight - gap - priceHeight) / 2;
    if (textBlock(ctx, name, { ...details, y: detailsY, height: nameHeight },
      { size: layout === 'dupla' ? 25 : 30, min: layout === 'dupla' ? 16 : 20,
        lines: layout === 'dupla' ? 3 : 2 })) warnings.push(entry.product.id);
    if (entry.price) money(ctx, entry, { x: details.x, y: detailsY + nameHeight + gap,
      width: Math.min(details.width, 380), height: priceHeight }, theme, true);
  } else if (horizontal) {
    const imageWidth = Math.min(inner.width * .28, inner.height * 1.05);
    const priceWidth = entry.price ? Math.min(inner.width * .31, featured ? 250 : 148) : 0;
    contain(ctx, image, inner.x, inner.y, imageWidth, inner.height);
    const nameBox = { x: inner.x + imageWidth + 10, y: inner.y + Math.max(0, (inner.height - 20) / 2),
      width: inner.width - imageWidth - priceWidth - (priceWidth ? 26 : 14), height: Math.min(inner.height, 20) };
    if (textBlock(ctx, name, nameBox, { size: 16, min: 16, lines: 1 })) warnings.push(entry.product.id);
    if (entry.price) money(ctx, entry, { x: inner.x + inner.width - priceWidth,
      y: inner.y + (inner.height - Math.min(inner.height, featured ? 93 : 64)) / 2,
      width: priceWidth, height: Math.min(inner.height, featured ? 93 : 64) }, theme, featured);
  } else {
    // Description above, then image and price on the same row in every grid card.
    const nameHeight = Math.min(20, inner.height * .44);
    if (textBlock(ctx, name, { ...inner, height: nameHeight },
      { size: 16, min: 16, lines: 1 })) warnings.push(entry.product.id);
    const row = { ...inner, y: inner.y + nameHeight + 7, height: inner.height - nameHeight - 7 };
    const imageWidth = entry.price ? row.width * .43 : row.width;
    contain(ctx, image, row.x, row.y, imageWidth, row.height);
    if (entry.price) {
      const priceHeight = Math.min(62, row.height * .85);
      money(ctx, entry, { x: row.x + imageWidth + 8, y: row.y + (row.height - priceHeight) / 2,
        width: row.width - imageWidth - 8, height: priceHeight }, theme);
    }
  }
}

function headerHeight(image) {
  if (!image) return 225;
  if (isGeneratedThemeBackground(image)) return THEME_HEADER_HEIGHT;
  // Leave room for campaign lettering extending slightly into the white area,
  // at the same width/zoom. Stories retain room for their stacked title/logo.
  const bandRatio = image.naturalHeight / image.naturalWidth > 1.5 ? .23 : .22;
  return Math.min(430, image.naturalHeight * bandRatio * (PAGE.width - PAGE.margin * 2) / image.naturalWidth) * HEADER_ZOOM;
}

function backgroundBands(ctx, image, theme, mode) {
  const { margin: m, width, height } = PAGE;
  const innerWidth = width - m * 2;
  if (!image) {
    rounded(ctx, m, m, innerWidth, 225, 12, '#edf4fa');
    textBlock(ctx, 'Vida Farmácias', { x: m + 30, y: m + 38, width: innerWidth - 60, height: 75 }, { size: 51, min: 30, weight: 800 });
    textBlock(ctx, 'OFERTAS PARA CUIDAR DE VOCÊ', { x: m + 33, y: m + 132, width: innerWidth - 66, height: 38 }, { size: 21, weight: 500 });
    return;
  }
  const sourceWidth = image.naturalWidth, sourceHeight = image.naturalHeight;
  if (mode === 'soft') {
    ctx.save(); ctx.globalAlpha = .14;
    contain(ctx, image, m, m, innerWidth, height - m * 2);
    ctx.restore();
  }
  // Slight centred zoom trims the lateral borders while preserving the title.
  const topHeight = headerHeight(image);
  if (isGeneratedThemeBackground(image)) {
    drawCompactThemeHeader(ctx, image, m, m, innerWidth, topHeight);
  } else {
    const topSourceWidth = sourceWidth / HEADER_ZOOM;
    // Continue the campaign artwork behind the transparent page-title area.
    const titleBandHeight = 38;
    const paintedHeight = topHeight + titleBandHeight;
    const topSourceHeight = paintedHeight * topSourceWidth / innerWidth;
    ctx.drawImage(image, (sourceWidth - topSourceWidth) / 2, 0, topSourceWidth, topSourceHeight,
      m, m, innerWidth, paintedHeight);
  }
  const footerHeight = isGeneratedThemeBackground(image) ? THEME_FOOTER_HEIGHT : LEGACY_FOOTER_HEIGHT;
  const bottomSourceHeight = footerHeight * sourceWidth / innerWidth;
  ctx.drawImage(image, 0, sourceHeight - bottomSourceHeight, sourceWidth, bottomSourceHeight,
    m, height - m - footerHeight, innerWidth, footerHeight);
}

export function drawA4Page(ctx, { selection = [], productImages = [], backgroundImage = null,
  theme = { fill: '#084f98', text: '#ffffff' }, layout = 'vitrine', title = '', footer = '', backgroundMode = 'bands', placeholders = false, storeInfo = null }) {
  ctx.save();
  ctx.setTransform(ctx.canvas.width / PAGE.width, 0, 0, ctx.canvas.height / PAGE.height, 0, 0);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, PAGE.width, PAGE.height);
  backgroundBands(ctx, backgroundImage, theme, backgroundMode);
  const headerShift = headerHeight(backgroundImage) - 225;
  const baseFooterArea = backgroundImage
    ? { x: 245, y: 1377, width: PAGE.width - 490, height: 67 }
    : { x: CONTENT.x + 12, y: 1374, width: CONTENT.width - 24, height: 75 };
  const includeStoreInfo = hasStoreInfo(storeInfo);
  const footerArea = includeStoreInfo
    ? { x: CONTENT.x + 12, y: 1320, width: CONTENT.width - 24, height: 140 }
    : baseFooterArea;
  const customFooterArea = includeStoreInfo && footer ? { ...footerArea, height: 30 } : footerArea;
  const storeFooterArea = includeStoreInfo
    ? { ...footerArea, y: footerArea.y + (footer ? 35 : 0), height: footerArea.height - (footer ? 35 : 0) }
    : null;
  // Reserve space for the store strip as well as any custom footer text.
  const productsBottom = footer || includeStoreInfo ? footerArea.y - 16 : PAGE.height - PAGE.margin - 25;
  const productsTop = CONTENT.y + headerShift - 30;
  const productArea = { ...CONTENT, y: productsTop, height: productsBottom - productsTop };
  textBlock(ctx, title, { x: CONTENT.x, y: 262 + headerShift, width: CONTENT.width - 140, height: 34 }, { size: 27, weight: 700, lines: 1 });
  textBlock(ctx, `${selection.length} ${selection.length === 1 ? 'OFERTA' : 'OFERTAS'}`,
    { x: CONTENT.x + CONTENT.width - 130, y: 270 + headerShift, width: 130, height: 24 }, { size: 16, weight: 500, align: 'center', lines: 1 });
  const warnings = [];
  const slots = getLayoutSlots(layout, placeholders ? 8 : selection.length, productArea);
  for (const slot of slots) {
    if (placeholders) {
      rounded(ctx, slot.x, slot.y, slot.width, slot.height, 10, '#f5f8fa', '#d7e1e8');
      textBlock(ctx, `Produto ${slot.index + 1}`, { x: slot.x + 10, y: slot.y + slot.height / 2 - 12, width: slot.width - 20, height: 30 }, { size: 20, color: MUTED, align: 'center', lines: 1 });
    } else productCard(ctx, selection[slot.index], productImages[slot.index], slot, theme, layout, warnings);
  }
  if (footer || includeStoreInfo) {
    if (backgroundImage && footer) rounded(ctx, customFooterArea.x - 8, customFooterArea.y - 6, customFooterArea.width + 16, customFooterArea.height + 12, 6, '#ffffff');
    if (footer) textBlock(ctx, footer, customFooterArea,
      { size: includeStoreInfo ? 12 : 16, min: 10, weight: 400, lines: includeStoreInfo ? 1 : 3, color: MUTED, align: 'center' });
    if (includeStoreInfo) drawStoreFooter(ctx, storeInfo, storeFooterArea, theme);
  }
  ctx.restore();
  return { warnings };
}
