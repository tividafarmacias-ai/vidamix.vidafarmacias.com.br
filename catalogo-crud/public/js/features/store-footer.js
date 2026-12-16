const FIELD_LABELS = Object.freeze({
  address: 'EndereÃ§o',
  openingHours: 'HorÃ¡rios',
  instagram: 'Instagram',
  facebook: 'Facebook',
  whatsapp: 'WhatsApp',
});

export function hasStoreInfo(profile) {
  return Boolean(profile && Object.keys(FIELD_LABELS).some(key => String(profile[key] || '').trim()));
}

export function storeFooterLines(profile) {
  if (!hasStoreInfo(profile)) return [];
  const value = key => String(profile[key] || '').trim().replace(/\s+/g, ' ');
  return Object.keys(FIELD_LABELS).filter(key => value(key))
    .map(key => `${FIELD_LABELS[key]}: ${value(key)}`);
}

function fitText(context, value, width) {
  if (context.measureText(value).width <= width) return value;
  let text = value;
  while (text.length > 1 && context.measureText(`${text}â€¦`).width > width) text = text.slice(0, -1);
  return text.length > 1 ? `${text}â€¦` : '';
}

/** Draws a compact store information strip in the supplied canvas coordinate system. */
export function drawStoreFooter(context, profile, area = null) {
  const lines = storeFooterLines(profile);
  if (!lines.length || !context?.canvas) return false;
  const bounds = area || {
    x: 0,
    y: context.canvas.height * .84,
    width: context.canvas.width,
    height: context.canvas.height * .16,
  };
  if (!(bounds.width > 0 && bounds.height > 0)) return false;
  context.save();
  try {
    context.globalAlpha = 1;
    context.fillStyle = 'rgba(13, 31, 48, 0.88)';
    context.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
    const padX = Math.min(bounds.width * .035, Math.max(8, bounds.height * .3));
    const lineHeight = bounds.height / (lines.length + 1);
    const fontSize = Math.max(8, Math.min(21, lineHeight * .56));
    context.font = `600 ${fontSize}px Arial, sans-serif`;
    context.fillStyle = '#ffffff';
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    lines.forEach((line, index) => {
      const fitted = fitText(context, line, Math.max(0, bounds.width - padX * 2));
      context.fillText(fitted, bounds.x + padX, bounds.y + lineHeight * (index + 1), bounds.width - padX * 2);
    });
  } finally {
    context.restore();
  }
  return true;
}
