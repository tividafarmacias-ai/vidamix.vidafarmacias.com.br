const STORE_FIELDS = ['address', 'openingHours', 'instagram', 'facebook', 'whatsapp'];

function valueOf(profile, field) {
  return String(profile?.[field] || '').trim().replace(/\s+/g, ' ');
}

export function hasStoreInfo(profile) {
  return STORE_FIELDS.some((field) => valueOf(profile, field));
}

/** Full-width footer band used when no explicit area is given; null when nothing is painted. */
export function getStoreFooterBounds(canvasWidth, canvasHeight, { hasContacts = false, hasValidity = false } = {}) {
  if (hasContacts) return { x: 0, y: canvasHeight * .84, width: canvasWidth, height: canvasHeight * .16 };
  if (hasValidity) return { x: 0, y: canvasHeight * .91, width: canvasWidth, height: canvasHeight * .09 };
  return null;
}

const PREFERENCE_PREFIX = 'vidamix:store-footer:v1:';

function preferenceStorage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

/** Whether the "Incluir dados da loja" checkbox was left on in this format; null if never chosen. */
export function readStoreFooterPreference(scope) {
  try {
    const value = preferenceStorage()?.getItem(PREFERENCE_PREFIX + scope);
    return value === '1' ? true : value === '0' ? false : null;
  } catch { return null; }
}

export function writeStoreFooterPreference(scope, enabled) {
  try { preferenceStorage()?.setItem(PREFERENCE_PREFIX + scope, enabled ? '1' : '0'); } catch { /* Storage is optional. */ }
}

/**
 * Remembers the checkbox per format. Only the user's own changes are stored, so a
 * checkbox disabled while store data loads (or is missing) never erases the choice.
 * Call the returned restore() once the store data is known and the input is enabled.
 */
export function bindStoreFooterPreference(input, scope) {
  if (!input) return { restore: () => false };
  input.addEventListener('change', () => writeStoreFooterPreference(scope, input.checked));
  return {
    restore() {
      const saved = readStoreFooterPreference(scope);
      if (saved === null || input.disabled || input.checked === saved) return false;
      input.checked = saved;
      return true;
    },
  };
}

function fitText(context, value, maxWidth) {
  const text = String(value || '');
  if (!text || maxWidth <= 0 || context.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  let low = 0;
  let high = text.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (context.measureText(`${text.slice(0, middle)}${ellipsis}`).width <= maxWidth) low = middle;
    else high = middle - 1;
  }
  return low ? `${text.slice(0, low)}${ellipsis}` : ellipsis;
}

function socialValue(profile, field) {
  let value = valueOf(profile, field);
  if (!value) return '';
  if (field === 'instagram') {
    value = value.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/?\?.*$/, '').replace(/\/$/, '');
    return value.startsWith('@') ? value : `@${value}`;
  }
  if (field === 'facebook') {
    value = value.replace(/^https?:\/\/(www\.)?facebook\.com\//i, '').replace(/\/?\?.*$/, '').replace(/\/$/, '');
    return value.startsWith('@') ? value : `/${value}`;
  }
  if (/^https?:\/\/api\.whatsapp\.com\/send\?/i.test(value)) {
    try { return new URL(value).searchParams.get('phone') || value; } catch { /* keep the entered value */ }
  }
  return value.replace(/^https?:\/\/(wa\.me|api\.whatsapp\.com)\//i, '').replace(/\/?\?.*$/, '').trim();
}

function roundedRect(context, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function drawIcon(context, type, centerX, centerY, size, color) {
  const half = size / 2;
  context.save();
  context.strokeStyle = color;
  context.fillStyle = color;
  context.lineWidth = Math.max(1.35, size * 0.095);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.translate(centerX, centerY);

  if (type === 'pin') {
    context.beginPath();
    context.moveTo(0, half * 1.65);
    context.bezierCurveTo(-half * .25, half * .9, -half, half * .15, -half, -half * .3);
    context.arc(0, -half * .3, half, Math.PI, 0);
    context.bezierCurveTo(half, half * .15, half * .25, half * .9, 0, half * 1.65);
    context.stroke();
    context.beginPath(); context.arc(0, -half * .3, half * .28, 0, Math.PI * 2); context.stroke();
  } else if (type === 'clock') {
    context.beginPath(); context.arc(0, 0, half * .88, 0, Math.PI * 2); context.stroke();
    context.beginPath(); context.moveTo(0, -half * .47); context.lineTo(0, 0); context.lineTo(half * .4, half * .22); context.stroke();
  } else if (type === 'whatsapp') {
    context.beginPath(); context.arc(0, 0, half * .86, 0, Math.PI * 2); context.stroke();
    context.beginPath(); context.moveTo(-half * .57, half * .58); context.lineTo(-half * .7, half * .97); context.lineTo(-half * .25, half * .76); context.stroke();
    context.beginPath();
    context.moveTo(-half * .34, -half * .38);
    context.quadraticCurveTo(-half * .52, -half * .2, -half * .25, half * .12);
    context.quadraticCurveTo(0, half * .46, half * .36, half * .19);
    context.stroke();
  } else if (type === 'instagram') {
    roundedRect(context, -half * .82, -half * .82, size * .82, size * .82, size * .22);
    context.stroke();
    context.beginPath(); context.arc(0, 0, half * .36, 0, Math.PI * 2); context.stroke();
    context.beginPath(); context.arc(half * .52, -half * .52, Math.max(1, size * .065), 0, Math.PI * 2); context.fill();
  } else if (type === 'facebook') {
    context.font = `700 ${size * 1.18}px Arial, sans-serif`;
    context.textAlign = 'center'; context.textBaseline = 'middle';
    context.fillText('f', 0, size * .06);
  }
  context.restore();
}

let backdropCanvas = null;

function createScratchCanvas(width, height) {
  if (typeof document !== 'undefined' && document.createElement) {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    return canvas;
  }
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(width, height);
  return null;
}

/**
 * Copies the artwork already painted under the panel as a low-resolution snapshot.
 * Scaling it back up with smoothing gives a frosted-glass blur in every browser,
 * including the ones without canvas `filter` support, and stays cheap per video frame.
 */
function captureBackdrop(context, x, y, width, height, blur) {
  const canvas = context.canvas;
  if (typeof context.getTransform !== 'function' || !canvas?.width || !canvas?.height) return null;
  const matrix = context.getTransform();
  if (Math.abs(matrix.b) > 1e-6 || Math.abs(matrix.c) > 1e-6) return null;
  const xs = [x * matrix.a + matrix.e, (x + width) * matrix.a + matrix.e];
  const ys = [y * matrix.d + matrix.f, (y + height) * matrix.d + matrix.f];
  const left = Math.max(0, Math.floor(Math.min(...xs)));
  const top = Math.max(0, Math.floor(Math.min(...ys)));
  const right = Math.min(canvas.width, Math.ceil(Math.max(...xs)));
  const bottom = Math.min(canvas.height, Math.ceil(Math.max(...ys)));
  const deviceWidth = right - left;
  const deviceHeight = bottom - top;
  if (deviceWidth < 4 || deviceHeight < 4) return null;

  const factor = Math.max(3, Math.min(32, (blur * Math.abs(matrix.a)) / 1.1));
  const smallWidth = Math.max(2, Math.round(deviceWidth / factor));
  const smallHeight = Math.max(2, Math.round(deviceHeight / factor));
  if (!backdropCanvas) backdropCanvas = createScratchCanvas(smallWidth, smallHeight);
  if (!backdropCanvas) return null;
  if (backdropCanvas.width !== smallWidth) backdropCanvas.width = smallWidth;
  if (backdropCanvas.height !== smallHeight) backdropCanvas.height = smallHeight;
  const scratch = backdropCanvas.getContext('2d');
  if (!scratch) return null;
  try {
    scratch.setTransform(1, 0, 0, 1, 0, 0);
    scratch.clearRect(0, 0, smallWidth, smallHeight);
    scratch.imageSmoothingEnabled = true;
    scratch.imageSmoothingQuality = 'high';
    scratch.drawImage(canvas, left, top, deviceWidth, deviceHeight, 0, 0, smallWidth, smallHeight);
  } catch {
    return null;
  }
  return { image: backdropCanvas, smallWidth, smallHeight, left, top, deviceWidth, deviceHeight };
}

function paintBackdrop(context, backdrop, x, y, width, height, radius) {
  if (!backdrop) return;
  context.save();
  roundedRect(context, x, y, width, height, radius);
  context.clip();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(backdrop.image, 0, 0, backdrop.smallWidth, backdrop.smallHeight,
    backdrop.left, backdrop.top, backdrop.deviceWidth, backdrop.deviceHeight);
  context.restore();
}

function measureRow(context, items, fontSize, iconSize, weight, gapRatio = 1.7) {
  context.font = `${weight} ${fontSize}px Arial, sans-serif`;
  const textWidths = items.map((item) => context.measureText(item.text).width);
  const iconGap = Math.max(5, fontSize * .42);
  const gap = fontSize * gapRatio;
  const fixed = items.length * (iconSize + iconGap) + gap * Math.max(0, items.length - 1);
  return { textWidths, iconGap, gap, fixed, total: fixed + textWidths.reduce((sum, width) => sum + width, 0) };
}

/** Draws icon + label pairs as one horizontally centred group, shrinking or truncating only when needed. */
function drawCenteredRow(context, items, options) {
  const { centerX, centerY, maxWidth, fontSize, minFontSize, iconSize, weight, color, accent } = options;
  if (!items.length || maxWidth <= 0) return;
  let font = fontSize;
  let icon = iconSize;
  let metrics = measureRow(context, items, font, icon, weight);
  if (metrics.total > maxWidth) {
    const ratio = Math.max(minFontSize / fontSize, maxWidth / metrics.total);
    font = fontSize * ratio;
    icon = iconSize * ratio;
    metrics = measureRow(context, items, font, icon, weight);
    // Tight footers (price tags) give the labels the room before truncating them.
    if (metrics.total > maxWidth) metrics = measureRow(context, items, font, icon, weight, .9);
  }
  let { textWidths } = metrics;
  if (metrics.total > maxWidth) {
    const available = Math.max(0, maxWidth - metrics.fixed);
    const natural = textWidths.reduce((sum, width) => sum + width, 0) || 1;
    textWidths = textWidths.map((width) => width * available / natural);
  }
  const total = metrics.fixed + textWidths.reduce((sum, width) => sum + width, 0);
  let cursor = centerX - total / 2;
  items.forEach((item, index) => {
    if (index) {
      const splitX = cursor - metrics.gap / 2;
      context.beginPath();
      context.moveTo(splitX, centerY - icon * .55);
      context.lineTo(splitX, centerY + icon * .55);
      context.strokeStyle = 'rgba(43, 57, 67, .2)';
      context.lineWidth = Math.max(1, font * .06);
      context.stroke();
    }
    drawIcon(context, item.type, cursor + icon / 2, centerY, icon, accent);
    cursor += icon + metrics.iconGap;
    context.font = `${weight} ${font}px Arial, sans-serif`;
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    context.fillStyle = color;
    context.fillText(fitText(context, item.text, textWidths[index]), cursor, centerY);
    cursor += textWidths[index] + metrics.gap;
  });
}

/** Paints store contact details and optional offer validity in the artwork footer. */
export function drawStoreFooter(context, profile, area = null, theme = null, validityText = '') {
  if (!context?.canvas) return;
  const canvasWidth = context.canvas.width;
  const canvasHeight = context.canvas.height;
  const hasContacts = hasStoreInfo(profile);
  const hasValidity = Boolean(String(validityText || '').trim());
  if (!hasContacts && !hasValidity) return;
  const bounds = area || getStoreFooterBounds(canvasWidth, canvasHeight, { hasContacts, hasValidity });
  if (!(bounds?.width > 0 && bounds.height > 0)) return;

  const outer = Math.max(3, Math.min(bounds.height * .065, bounds.width * .025));
  const x = bounds.x + outer;
  const y = bounds.y + outer;
  const width = Math.max(1, bounds.width - outer * 2);
  const height = Math.max(1, bounds.height - outer * 2);
  const scale = Math.max(.46, Math.min(1.55, bounds.width / 900, bounds.height / 155));
  const radius = Math.min(height * .24, 26 * scale);
  const accent = theme?.fill || '#2874ad';
  const ink = '#1f2d38';
  const softInk = '#34444f';
  const address = valueOf(profile, 'address');
  const hours = valueOf(profile, 'openingHours');
  const primaryItems = [
    { type: 'pin', text: address },
    { type: 'clock', text: hours },
  ].filter((item) => item.text);
  const socialItems = [
    { type: 'whatsapp', text: socialValue(profile, 'whatsapp') },
    { type: 'instagram', text: socialValue(profile, 'instagram') },
    { type: 'facebook', text: socialValue(profile, 'facebook') },
  ].filter((item) => item.text);

  // Snapshot what sits behind the panel before the panel itself is painted.
  const backdrop = captureBackdrop(context, x, y, width, height, Math.max(8, 18 * scale));

  context.save();
  context.globalAlpha *= .97;
  context.shadowColor = 'rgba(22, 36, 48, .18)';
  context.shadowBlur = Math.max(3, 10 * scale);
  context.shadowOffsetY = Math.max(1, 3 * scale);
  roundedRect(context, x, y, width, height, radius);
  context.fillStyle = backdrop ? 'rgba(255, 255, 255, .5)' : 'rgba(255, 255, 255, .76)';
  context.fill();
  context.shadowColor = 'transparent'; context.shadowBlur = 0; context.shadowOffsetY = 0;

  // Frosted glass: the blurred artwork, then a light veil that keeps the text readable.
  paintBackdrop(context, backdrop, x, y, width, height, radius);
  if (backdrop) {
    roundedRect(context, x, y, width, height, radius);
    context.fillStyle = 'rgba(255, 255, 255, .64)';
    context.fill();
  }
  roundedRect(context, x, y, width, height, radius);
  context.lineWidth = Math.max(1, scale * 1.1);
  context.strokeStyle = 'rgba(255, 255, 255, .9)';
  context.stroke();

  // A fine theme-colored highlight lets the transparent panel belong to each campaign.
  context.beginPath();
  context.moveTo(x + radius, y + 1);
  context.lineTo(x + width - radius, y + 1);
  context.strokeStyle = accent;
  context.globalAlpha *= .18;
  context.lineWidth = Math.max(1, scale * 2.5);
  context.stroke();
  context.globalAlpha /= .18;

  const padX = Math.max(10, width * .045);
  const contentWidth = width - padX * 2;
  const centerX = x + width / 2;
  const rows = [];
  if (primaryItems.length) rows.push('primary');
  if (socialItems.length) rows.push('social');
  if (hasValidity) rows.push('validity');
  const padY = height * .06;
  const rowHeight = (height - padY * 2) / rows.length;
  const rowCenter = (name) => y + padY + rowHeight * (rows.indexOf(name) + .5);
  const mainFont = Math.min(Math.max(10, 27 * scale), rowHeight * .5);
  const socialFont = Math.min(Math.max(9, 22 * scale), rowHeight * .44);

  if (primaryItems.length) {
    drawCenteredRow(context, primaryItems, { centerX, centerY: rowCenter('primary'), maxWidth: contentWidth,
      fontSize: mainFont, minFontSize: Math.min(mainFont, 9), iconSize: mainFont * 1.08, weight: 700, color: ink, accent });
  }

  if (socialItems.length) {
    if (primaryItems.length) {
      const dividerY = y + padY + rowHeight * rows.indexOf('social');
      const dividerHalf = contentWidth * .42;
      context.beginPath(); context.moveTo(centerX - dividerHalf, dividerY); context.lineTo(centerX + dividerHalf, dividerY);
      context.strokeStyle = 'rgba(43, 57, 67, .13)'; context.lineWidth = Math.max(1, scale * .8); context.stroke();
    }
    drawCenteredRow(context, socialItems, { centerX, centerY: rowCenter('social'), maxWidth: contentWidth,
      fontSize: socialFont, minFontSize: Math.min(socialFont, 8), iconSize: socialFont * 1.15, weight: 650, color: softInk, accent });
  }

  if (hasValidity) {
    let validityFont = Math.min(Math.max(9, 19 * scale), rowHeight * .42);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = softInk;
    do {
      context.font = `650 ${validityFont}px Arial, sans-serif`;
      if (context.measureText(validityText).width <= contentWidth || validityFont <= 9) break;
      validityFont -= 1;
    } while (validityFont > 9);
    context.fillText(validityText, centerX, rowCenter('validity'));
  }
  context.restore();
}
