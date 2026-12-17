const STORE_FIELDS = ['address', 'openingHours', 'instagram', 'facebook', 'whatsapp'];

function valueOf(profile, field) {
  return String(profile?.[field] || '').trim().replace(/\s+/g, ' ');
}

export function hasStoreInfo(profile) {
  return STORE_FIELDS.some((field) => valueOf(profile, field));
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

function drawFooterLabel(context, text, x, centerY, width, fontSize, color, weight = 600) {
  if (!text || width <= 0) return;
  context.font = `${weight} ${fontSize}px Arial, sans-serif`;
  const measured = context.measureText(text).width;
  const fittedFontSize = measured > width
    ? Math.max(Math.min(8, fontSize), fontSize * width / measured)
    : fontSize;
  context.font = `${weight} ${fittedFontSize}px Arial, sans-serif`;
  context.textAlign = 'left';
  context.textBaseline = 'middle';
  context.fillStyle = color;
  context.fillText(fitText(context, text, width), x, centerY);
}

function drawSocialItem(context, { type, value, x, centerY, width, fontSize, iconSize, accent, ink }) {
  if (!value || width <= 0) return;
  const iconCenter = x + iconSize / 2;
  drawIcon(context, type, iconCenter, centerY, iconSize, accent);
  drawFooterLabel(context, value, x + iconSize + Math.max(6, fontSize * .42), centerY,
    width - iconSize - Math.max(6, fontSize * .42), fontSize, ink, 650);
}

/** Paints store contact details and optional offer validity in the artwork footer. */
export function drawStoreFooter(context, profile, area = null, theme = null, validityText = '') {
  if (!context?.canvas) return;
  const canvasWidth = context.canvas.width;
  const canvasHeight = context.canvas.height;
  const hasContacts = hasStoreInfo(profile);
  const hasValidity = Boolean(String(validityText || '').trim());
  if (!hasContacts && !hasValidity) return;
  const bounds = area || (hasContacts
    ? { x: 0, y: canvasHeight * .84, width: canvasWidth, height: canvasHeight * .16 }
    : { x: 0, y: canvasHeight * .91, width: canvasWidth, height: canvasHeight * .09 });
  if (!(bounds.width > 0 && bounds.height > 0)) return;

  const outer = Math.max(3, Math.min(bounds.height * .065, bounds.width * .025));
  const x = bounds.x + outer;
  const y = bounds.y + outer;
  const width = Math.max(1, bounds.width - outer * 2);
  const height = Math.max(1, bounds.height - outer * 2);
  const scale = Math.max(.46, Math.min(1.55, bounds.width / 900, bounds.height / 155));
  const radius = Math.min(height * .24, 26 * scale);
  const accent = theme?.fill || '#2874ad';
  const ink = '#24323d';
  const softInk = '#41515d';
  const address = valueOf(profile, 'address');
  const hours = valueOf(profile, 'openingHours');
  const socials = [
    { type: 'whatsapp', value: socialValue(profile, 'whatsapp') },
    { type: 'instagram', value: socialValue(profile, 'instagram') },
    { type: 'facebook', value: socialValue(profile, 'facebook') },
  ].filter((item) => item.value);

  context.save();
  context.globalAlpha *= .97;
  context.shadowColor = 'rgba(22, 36, 48, .18)';
  context.shadowBlur = Math.max(3, 10 * scale);
  context.shadowOffsetY = Math.max(1, 3 * scale);
  roundedRect(context, x, y, width, height, radius);
  context.fillStyle = 'rgba(255, 255, 255, .76)';
  context.fill();
  context.shadowColor = 'transparent'; context.shadowBlur = 0; context.shadowOffsetY = 0;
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

  const padX = Math.max(8, width * .035);
  const contentX = x + padX;
  const contentWidth = width - padX * 2;
  const hasPrimaryInfo = Boolean(address || hours);
  const hasSocialInfo = socials.length > 0;
  const topCenter = y + height * (hasValidity
    ? (hasSocialInfo ? .22 : .35)
    : (hasSocialInfo ? .32 : .5));
  const dividerY = y + height * (hasValidity ? .4 : .565);
  const socialCenter = y + height * (hasValidity
    ? (hasPrimaryInfo ? .57 : .35)
    : (hasPrimaryInfo ? .78 : .5));
  const mainFont = Math.max(9, 23 * scale);
  const socialFont = Math.max(8, 19 * scale);
  const iconSize = Math.max(10, 25 * scale);

  // Address and opening hours share the first row, like the supplied reference.
  if (address && hours) {
    const addressShare = Math.max(.38, Math.min(.7, address.length / (address.length + hours.length)));
    const addressWidth = contentWidth * addressShare;
    const iconX = contentX + iconSize / 2;
    drawIcon(context, 'pin', iconX, topCenter, iconSize, accent);
    drawFooterLabel(context, address, contentX + iconSize + 8 * scale, topCenter,
      addressWidth - iconSize - 14 * scale, mainFont, ink, 700);
    const splitX = contentX + addressWidth;
    context.beginPath(); context.moveTo(splitX, topCenter - iconSize * .55); context.lineTo(splitX, topCenter + iconSize * .55);
    context.strokeStyle = 'rgba(43, 57, 67, .18)'; context.lineWidth = Math.max(1, scale); context.stroke();
    const hoursX = splitX + 13 * scale;
    drawIcon(context, 'clock', hoursX + iconSize / 2, topCenter, iconSize, accent);
    drawFooterLabel(context, hours, hoursX + iconSize + 8 * scale, topCenter,
      x + width - padX - (hoursX + iconSize + 8 * scale), mainFont, ink, 700);
  } else if (address || hours) {
    const type = address ? 'pin' : 'clock';
    drawIcon(context, type, contentX + iconSize / 2, topCenter, iconSize, accent);
    drawFooterLabel(context, address || hours, contentX + iconSize + 8 * scale, topCenter,
      contentWidth - iconSize - 12 * scale, mainFont, ink, 700);
  }

  if (hasSocialInfo) {
    if (hasPrimaryInfo) {
      context.beginPath(); context.moveTo(contentX, dividerY); context.lineTo(contentX + contentWidth, dividerY);
      context.strokeStyle = 'rgba(43, 57, 67, .12)'; context.lineWidth = Math.max(1, scale * .8); context.stroke();
    }
    const itemWidth = contentWidth / socials.length;
    const socialIcon = Math.max(9, 22 * scale);
    socials.forEach((item, index) => {
      const itemX = contentX + itemWidth * index;
      if (index) {
        context.beginPath(); context.moveTo(itemX, socialCenter - socialIcon * .62); context.lineTo(itemX, socialCenter + socialIcon * .62);
        context.strokeStyle = 'rgba(43, 57, 67, .12)'; context.lineWidth = Math.max(1, scale * .8); context.stroke();
      }
      drawSocialItem(context, { ...item, x: itemX + 5 * scale, centerY: socialCenter,
        width: itemWidth - 10 * scale, fontSize: socialFont, iconSize: socialIcon, accent, ink: softInk });
    });
  }
  if (hasValidity) {
    let validityFont = Math.max(9, 17 * scale);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = softInk;
    do {
      context.font = `650 ${validityFont}px Arial, sans-serif`;
      if (context.measureText(validityText).width <= contentWidth || validityFont <= 9) break;
      validityFont -= 1;
    } while (validityFont > 9);
    const validityCenter = y + height * (hasPrimaryInfo || hasSocialInfo ? .84 : .5);
    context.fillText(validityText, x + width / 2, validityCenter);
  }
  context.restore();
}
