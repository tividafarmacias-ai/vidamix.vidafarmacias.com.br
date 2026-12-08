import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { isSupportedStoryBackground } from './background-service.mjs';

const MASTER_WIDTH = 1080;
const MASTER_HEIGHT = 1440;
const STORIES_HEIGHT = 1920;
const FEED_HEIGHT = 1350;
const INDOOR_WIDTH = 1920;
const INDOOR_HEIGHT = 1080;
const HEADER_END = 0.237;
const FOOTER_START = 0.921;
const HEADER_CORRIDORS = [0.145, 0.28, 0.725, 0.89];
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const THEME_FILE = /^(.+)--tema-v1--([a-f0-9-]{36})\.png$/i;

function slugify(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 80) || 'tema';
}

function validateMaster(file) {
  const extension = path.extname(String(file?.filename || '')).toLowerCase();
  if (!['.png', '.jpg', '.jpeg', '.webp'].includes(extension)) {
    throw new Error('Use uma imagem mestre PNG, JPG, JPEG ou WEBP.');
  }
  if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(String(file?.contentType || '').toLowerCase())) {
    throw new Error('O arquivo enviado não parece ser uma imagem suportada.');
  }
  if (!file.buffer?.length || file.buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('A imagem mestre deve ter entre 1 byte e 20 MB.');
  }
  return extension;
}

function boundaries(width, ratios) {
  return [0, ...ratios.map((ratio) => Math.round(width * ratio)), width];
}

async function makeSegment(image, left, top, width, height) {
  return sharp(image).extract({ left, top, width, height }).png().toBuffer();
}

async function composeSegments(width, height, segments) {
  const layers = [];
  let left = 0;
  for (const { input, outputWidth } of segments) {
    const buffer = outputWidth === input.width
      ? await makeSegment(input.buffer, input.left, input.top, input.width, input.height)
      : await sharp(input.buffer).extract({
        left: input.left, top: input.top, width: input.width, height: input.height,
      }).resize(outputWidth, input.height, { fit: 'fill' }).png().toBuffer();
    layers.push({ input: buffer, left, top: 0 });
    left += outputWidth;
  }
  const output = await sharp({
    create: { width, height, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } },
  }).composite(layers).png().toBuffer();
  return output;
}

async function stretchAcrossWidth(image, { sourceWidth, top, height, targetWidth, cuts, stretchedPieces }) {
  const points = boundaries(sourceWidth, cuts);
  const baseWidths = points.slice(1).map((point, index) => point - points[index]);
  const expansion = targetWidth - sourceWidth;
  const stretchCount = stretchedPieces.length;
  const additions = baseWidths.map(() => 0);
  let allocated = 0;
  stretchedPieces.forEach((index, position) => {
    const extra = position === stretchCount - 1 ? expansion - allocated : Math.floor(expansion / stretchCount);
    additions[index] = extra;
    allocated += extra;
  });
  const segments = baseWidths.map((width, index) => ({
    input: { buffer: image, left: points[index], top, width, height },
    outputWidth: width + additions[index],
  }));
  return composeSegments(targetWidth, height, segments);
}

async function createStoryVariant(master) {
  const normalized = await sharp(master).rotate().resize(MASTER_WIDTH, MASTER_HEIGHT, { fit: 'fill' }).png().toBuffer();
  const headerEnd = Math.round(MASTER_HEIGHT * HEADER_END);
  const footerStart = Math.round(MASTER_HEIGHT * FOOTER_START);
  const cut = Math.round((headerEnd + footerStart) / 2);
  const extension = STORIES_HEIGHT - MASTER_HEIGHT;
  const parts = [
    await makeSegment(normalized, 0, 0, MASTER_WIDTH, cut),
    await sharp(normalized).extract({ left: 0, top: cut, width: MASTER_WIDTH, height: 1 })
      .resize(MASTER_WIDTH, extension + 1, { fit: 'fill' }).png().toBuffer(),
    await makeSegment(normalized, 0, cut + 1, MASTER_WIDTH, footerStart - cut - 1),
    await makeSegment(normalized, 0, footerStart, MASTER_WIDTH, MASTER_HEIGHT - footerStart),
  ];
  const tops = [0, cut, cut + extension + 1, cut + extension + footerStart - cut];
  const layers = parts.map((input, index) => ({ input, left: 0, top: tops[index] }));
  return sharp({
    create: { width: MASTER_WIDTH, height: STORIES_HEIGHT, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } },
  }).composite(layers).png().toBuffer();
}

async function createFeedVariant(master) {
  const normalized = await sharp(master).rotate().resize(MASTER_WIDTH, MASTER_HEIGHT, { fit: 'fill' }).png().toBuffer();
  const headerEnd = Math.round(MASTER_HEIGHT * HEADER_END);
  const footerStart = Math.round(MASTER_HEIGHT * FOOTER_START);
  const footerHeight = MASTER_HEIGHT - footerStart;
  const removedHeight = MASTER_HEIGHT - FEED_HEIGHT;
  const cut = Math.round((headerEnd + footerStart) / 2);
  const header = await makeSegment(normalized, 0, 0, MASTER_WIDTH, headerEnd);
  const centerTop = await makeSegment(normalized, 0, headerEnd, MASTER_WIDTH, cut - headerEnd);
  const centerBottom = await makeSegment(normalized, 0, cut + removedHeight, MASTER_WIDTH, footerStart - cut - removedHeight);
  const footer = await makeSegment(normalized, 0, footerStart, MASTER_WIDTH, footerHeight);
  return sharp({
    create: { width: MASTER_WIDTH, height: FEED_HEIGHT, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } },
  }).composite([
    { input: header, left: 0, top: 0 },
    { input: centerTop, left: 0, top: headerEnd },
    { input: centerBottom, left: 0, top: cut },
    { input: footer, left: 0, top: footerStart - removedHeight },
  ]).png().toBuffer();
}

async function createIndoorVariant(master) {
  const sourceWidth = Math.round(INDOOR_HEIGHT * 3 / 4);
  const scaled = await sharp(master).rotate().resize(sourceWidth, INDOOR_HEIGHT, { fit: 'fill' }).png().toBuffer();
  const headerEnd = Math.round(INDOOR_HEIGHT * HEADER_END);
  const footerStart = Math.round(INDOOR_HEIGHT * FOOTER_START);
  const header = await stretchAcrossWidth(scaled, {
    sourceWidth, top: 0, height: headerEnd, targetWidth: INDOOR_WIDTH,
    cuts: HEADER_CORRIDORS, stretchedPieces: [1, 3],
  });
  const body = await stretchAcrossWidth(scaled, {
    sourceWidth, top: headerEnd, height: footerStart - headerEnd, targetWidth: INDOOR_WIDTH,
    cuts: [0.47, 0.53], stretchedPieces: [1],
  });
  const footerHeight = INDOOR_HEIGHT - footerStart;
  const footer = await sharp(scaled).extract({ left: 0, top: footerStart, width: sourceWidth, height: footerHeight })
    .resize(INDOOR_WIDTH, footerHeight, { fit: 'fill' }).png().toBuffer();
  return sharp({
    create: { width: INDOOR_WIDTH, height: INDOOR_HEIGHT, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } },
  }).composite([
    { input: header, left: 0, top: 0 },
    { input: body, left: 0, top: headerEnd },
    { input: footer, left: 0, top: footerStart },
  ]).png().toBuffer();
}

async function writeAtomically(files) {
  const staged = files.map(({ filePath, buffer }) => ({
    filePath,
    buffer,
    temporary: `${filePath}.${randomUUID()}.tmp`,
  }));
  const committed = [];
  try {
    for (const { filePath, temporary } of staged) {
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      const entry = staged.find((candidate) => candidate.temporary === temporary);
      await fs.writeFile(temporary, entry.buffer, { flag: 'wx' });
    }
    for (const { filePath, temporary } of staged) {
      await fs.rename(temporary, filePath);
      committed.push(filePath);
    }
  } catch (error) {
    await Promise.all([
      ...staged.map(({ temporary }) => fs.unlink(temporary).catch(() => {})),
      ...committed.map((filePath) => fs.unlink(filePath).catch(() => {})),
    ]);
    throw error;
  }
}

export function isGeneratedBackgroundTheme(fileName) {
  return THEME_FILE.test(path.basename(String(fileName || '')));
}

export function createBackgroundThemeManager({ directories, masterDirectory }) {
  const formatDirectories = [directories.stories, directories.feed, directories['indoor-h']];

  async function add({ name, master }) {
    if (!master) throw new Error('Selecione a imagem mestre do tema.');
    const extension = validateMaster(master);
    let metadata;
    try {
      metadata = await sharp(master.buffer, { limitInputPixels: 64_000_000 }).rotate().metadata();
    } catch (error) {
      throw new Error('Não foi possível ler a imagem mestre. Verifique se o arquivo está íntegro.');
    }
    const { width, height } = metadata.autoOrient || metadata;
    if (!width || !height || width < 600 || height < 800 || Math.abs(width / height - 0.75) > 0.012) {
      throw new Error('A imagem mestre deve seguir o formato 3:4 (por exemplo, 1080 × 1440 px).');
    }

    const safeName = slugify(name || path.basename(master.filename, extension));
    const id = randomUUID();
    const filename = `${safeName}--tema-v1--${id}.png`;
    const wallpaperName = filename.replace(/\.png$/i, '-wallpaper.png');
    const masterFilename = `${safeName}--${id}${extension}`;
    let variants;
    try {
      variants = await Promise.all([
        createStoryVariant(master.buffer), createFeedVariant(master.buffer), createIndoorVariant(master.buffer),
      ]);
    } catch (error) {
      throw new Error('Não foi possível gerar os formatos do tema. Verifique a imagem mestre.');
    }
    await writeAtomically([
      { filePath: path.join(masterDirectory, masterFilename), buffer: master.buffer },
      { filePath: path.join(directories.stories, filename), buffer: variants[0] },
      { filePath: path.join(directories.stories, wallpaperName), buffer: variants[0] },
      { filePath: path.join(directories.feed, filename), buffer: variants[1] },
      { filePath: path.join(directories['indoor-h'], filename), buffer: variants[2] },
      { filePath: path.join(directories['indoor-h'], wallpaperName), buffer: variants[2] },
    ]);
    return { arquivo: filename, master_arquivo: masterFilename, message: 'Tema gerado nos três formatos.' };
  }

  async function remove(fileName) {
    const basename = path.basename(String(fileName || ''));
    if (basename !== fileName || basename.includes('\\') || !isSupportedStoryBackground(basename)) return false;
    const match = THEME_FILE.exec(basename);
    if (!match) return false;
    const masterCandidates = await fs.readdir(masterDirectory).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const master = masterCandidates.find((entry) => entry.includes(`--${match[2]}.`));
    const paths = formatDirectories.map((directory) => path.join(directory, basename));
    const wallpaperName = basename.replace(/\.([^.]+)$/i, '-wallpaper.$1');
    paths.push(path.join(directories.stories, wallpaperName), path.join(directories['indoor-h'], wallpaperName));
    if (master) paths.push(path.join(masterDirectory, master));
    const results = await Promise.all(paths.map(async (filePath) => {
      try { await fs.unlink(filePath); return true; }
      catch (error) { if (error.code === 'ENOENT') return false; throw error; }
    }));
    return results.some(Boolean);
  }

  return { add, remove };
}
