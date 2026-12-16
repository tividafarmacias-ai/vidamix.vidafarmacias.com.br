import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { isSupportedStoryBackground } from './background-service.mjs';

const MASTER_WIDTH = 1080;
const MASTER_HEIGHT_3_4 = 1440;
const MASTER_HEIGHT_4_5 = 1350;
const STORIES_HEIGHT = 1920;
const FEED_HEIGHT = 1350;
const INDOOR_WIDTH = 1920;
const INDOOR_HEIGHT = 1080;
const HEADER_END = 0.237;
const FOOTER_START = 0.921;
const HEADER_CORRIDORS = [0.16, 0.22, 0.78, 0.84];
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const THEME_FILE = /^(.+)--tema-v1--([a-f0-9-]{36})\.png$/i;

function getMasterHeight(width, height) {
  if (!width || !height || width < 600 || height < 800) return 0;
  const ratio = width / height;
  if (Math.abs(ratio - 0.75) <= 0.012) return MASTER_HEIGHT_3_4;
  if (Math.abs(ratio - 0.8) <= 0.012) return MASTER_HEIGHT_4_5;
  return 0;
}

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

function sampleCorridorColor(rawImage, row, left, width) {
  const { data, info: { width: imageWidth, channels } } = rawImage;
  const totals = [0, 0, 0];
  for (let x = left; x < left + width; x++) {
    const offset = (row * imageWidth + x) * channels;
    for (let channel = 0; channel < 3; channel++) totals[channel] += data[offset + channel];
  }
  return totals.map((total) => Math.round(total / width));
}

async function preserveOverhangAcrossWidth(image, rawImage, {
  sourceWidth, top, height, targetWidth, cuts, stretchedPieces,
}) {
  const points = boundaries(sourceWidth, cuts);
  const baseWidths = points.slice(1).map((point, index) => point - points[index]);
  const expansion = targetWidth - sourceWidth;
  const additions = baseWidths.map(() => 0);
  let allocated = 0;
  stretchedPieces.forEach((index, position) => {
    const extra = position === stretchedPieces.length - 1
      ? expansion - allocated : Math.floor(expansion / stretchedPieces.length);
    additions[index] = extra;
    allocated += extra;
  });

  const layers = [];
  let left = 0;
  for (let index = 0; index < baseWidths.length; index++) {
    const width = baseWidths[index];
    const buffer = await makeSegment(image, points[index], top, width, height);
    layers.push({ input: buffer, left, top: 0 });
    left += width;
    if (additions[index] > 0) {
      const fillData = Buffer.alloc(additions[index] * height * 3);
      for (let row = 0; row < height; row++) {
        const color = sampleCorridorColor(rawImage, top + row, points[index], width);
        for (let x = 0; x < additions[index]; x++) {
          const offset = (row * additions[index] + x) * 3;
          fillData[offset] = color[0];
          fillData[offset + 1] = color[1];
          fillData[offset + 2] = color[2];
        }
      }
      const fill = await sharp(fillData, {
        raw: { width: additions[index], height, channels: 3 },
      }).png().toBuffer();
      layers.push({ input: fill, left, top: 0 });
      left += additions[index];
    }
  }
  return sharp({
    create: { width: targetWidth, height, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } },
  }).composite(layers).png().toBuffer();
}

function corridorRowRange(rawImage, row, startRatio, endRatio) {
  const { data, info: { width, channels } } = rawImage;
  const start = Math.round(width * startRatio);
  const end = Math.round(width * endRatio);
  const minimum = [255, 255, 255];
  const maximum = [0, 0, 0];
  for (let x = start; x < end; x++) {
    const offset = (row * width + x) * channels;
    for (let channel = 0; channel < 3; channel++) {
      const value = data[offset + channel];
      minimum[channel] = Math.min(minimum[channel], value);
      maximum[channel] = Math.max(maximum[channel], value);
    }
  }
  return Math.max(...maximum.map((value, channel) => value - minimum[channel]));
}

function corridorAverageColor(rawImage, row, startRatio, endRatio) {
  const { data, info: { width, channels } } = rawImage;
  const start = Math.round(width * startRatio);
  const end = Math.round(width * endRatio);
  const totals = [0, 0, 0];
  for (let x = start; x < end; x++) {
    const offset = (row * width + x) * channels;
    for (let channel = 0; channel < 3; channel++) totals[channel] += data[offset + channel];
  }
  return totals.map((total) => Math.round(total / (end - start)));
}

function colorsAreClose(first, second, threshold = 6) {
  return first.every((value, channel) => Math.abs(value - second[channel]) <= threshold);
}

function findSolidCenterStart(rawImage, start, end) {
  const threshold = 18;
  const stableRows = 4;
  for (let row = start; row <= end - stableRows; row++) {
    let solid = true;
    for (let offset = 0; offset < stableRows; offset++) {
      const currentRow = row + offset;
      const centerColor = corridorAverageColor(rawImage, currentRow, 0.47, 0.53);
      const leftColor = corridorAverageColor(rawImage, currentRow, 0.10, 0.14);
      const rightColor = corridorAverageColor(rawImage, currentRow, 0.86, 0.90);
      if (corridorRowRange(rawImage, currentRow, 0.47, 0.53) > threshold
        || !colorsAreClose(centerColor, leftColor)
        || !colorsAreClose(centerColor, rightColor)) {
        solid = false;
        break;
      }
    }
    if (solid) return row;
  }
  return end;
}

function solidSideCorridors(rawImage, start, end) {
  const threshold = 18;
  for (let row = start; row < end; row++) {
    if (corridorRowRange(rawImage, row, HEADER_CORRIDORS[0], HEADER_CORRIDORS[1]) > threshold
      || corridorRowRange(rawImage, row, HEADER_CORRIDORS[2], HEADER_CORRIDORS[3]) > threshold) return false;
  }
  return true;
}

async function createStoryVariant(master, masterHeight) {
  const normalized = await sharp(master).rotate().resize(MASTER_WIDTH, masterHeight, { fit: 'fill' }).png().toBuffer();
  const headerEnd = Math.round(masterHeight * HEADER_END);
  const footerStart = Math.round(masterHeight * FOOTER_START);
  const cut = Math.round((headerEnd + footerStart) / 2);
  const extension = STORIES_HEIGHT - masterHeight;
  const parts = [
    await makeSegment(normalized, 0, 0, MASTER_WIDTH, cut),
    await sharp(normalized).extract({ left: 0, top: cut, width: MASTER_WIDTH, height: 1 })
      .resize(MASTER_WIDTH, extension + 1, { fit: 'fill' }).png().toBuffer(),
    await makeSegment(normalized, 0, cut + 1, MASTER_WIDTH, footerStart - cut - 1),
    await makeSegment(normalized, 0, footerStart, MASTER_WIDTH, masterHeight - footerStart),
  ];
  const tops = [0, cut, cut + extension + 1, cut + extension + footerStart - cut];
  const layers = parts.map((input, index) => ({ input, left: 0, top: tops[index] }));
  return sharp({
    create: { width: MASTER_WIDTH, height: STORIES_HEIGHT, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } },
  }).composite(layers).png().toBuffer();
}

async function createFeedVariant(master, masterHeight) {
  const normalized = await sharp(master).rotate().resize(MASTER_WIDTH, masterHeight, { fit: 'fill' }).png().toBuffer();
  const headerEnd = Math.round(masterHeight * HEADER_END);
  const footerStart = Math.round(masterHeight * FOOTER_START);
  const footerHeight = masterHeight - footerStart;
  const removedHeight = masterHeight - FEED_HEIGHT;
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

async function createIndoorVariant(master, masterHeight) {
  const sourceWidth = Math.round(INDOOR_HEIGHT * MASTER_WIDTH / masterHeight);
  const scaled = await sharp(master).rotate().resize(sourceWidth, INDOOR_HEIGHT, { fit: 'fill' }).png().toBuffer();
  const headerEnd = Math.round(INDOOR_HEIGHT * HEADER_END);
  const footerStart = Math.round(INDOOR_HEIGHT * FOOTER_START);
  const header = await stretchAcrossWidth(scaled, {
    sourceWidth, top: 0, height: headerEnd, targetWidth: INDOOR_WIDTH,
    cuts: HEADER_CORRIDORS, stretchedPieces: [1, 3],
  });
  const bodyHeight = footerStart - headerEnd;
  const rawImage = await sharp(scaled).raw().toBuffer({ resolveWithObject: true });
  const solidCenterStart = findSolidCenterStart(rawImage, headerEnd, footerStart);
  const hasHeaderOverhang = solidCenterStart > headerEnd
    && solidSideCorridors(rawImage, headerEnd, solidCenterStart);
  const bodyLayers = [];
  let bodyTop = 0;
  if (hasHeaderOverhang) {
    const overhangHeight = solidCenterStart - headerEnd;
    bodyLayers.push({
      input: await preserveOverhangAcrossWidth(scaled, rawImage, {
        sourceWidth, top: headerEnd, height: overhangHeight, targetWidth: INDOOR_WIDTH,
        cuts: HEADER_CORRIDORS, stretchedPieces: [1, 3],
      }),
      left: 0,
      top: bodyTop,
    });
    bodyTop += overhangHeight;
  }
  if (bodyTop < bodyHeight) {
    const sourceTop = headerEnd + bodyTop;
    const centerBody = await stretchAcrossWidth(scaled, {
      sourceWidth, top: sourceTop, height: bodyHeight - bodyTop, targetWidth: INDOOR_WIDTH,
      cuts: [0.47, 0.53], stretchedPieces: [1],
    });
    bodyLayers.push({ input: centerBody, left: 0, top: bodyTop });
  }
  const body = await sharp({
    create: { width: INDOOR_WIDTH, height: bodyHeight, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } },
  }).composite(bodyLayers).png().toBuffer();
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
    const masterHeight = getMasterHeight(width, height);
    if (!masterHeight) throw new Error('A imagem mestre deve seguir o formato 3:4 ou 4:5 (por exemplo, 1080 × 1440 ou 1080 × 1350 px).');

    const safeName = slugify(name || path.basename(master.filename, extension));
    const id = randomUUID();
    const filename = `${safeName}--tema-v1--${id}.png`;
    const wallpaperName = filename.replace(/\.png$/i, '-wallpaper.png');
    const masterFilename = `${safeName}--${id}${extension}`;
    let variants;
    try {
      variants = await Promise.all([
        createStoryVariant(master.buffer, masterHeight),
        createFeedVariant(master.buffer, masterHeight),
        createIndoorVariant(master.buffer, masterHeight),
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

  async function regenerate(fileName) {
    const basename = path.basename(String(fileName || ''));
    const match = THEME_FILE.exec(basename);
    if (basename !== fileName || !match) throw new Error('Tema inválido para regenerar.');
    const candidates = await fs.readdir(masterDirectory).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const masterFilename = candidates.find((entry) => entry.startsWith(`${match[1]}--${match[2]}.`));
    if (!masterFilename) throw new Error('A imagem mestre original deste tema não foi encontrada.');
    const extension = path.extname(masterFilename).toLowerCase();
    const contentType = extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp' : 'image/jpeg';
    const buffer = await fs.readFile(path.join(masterDirectory, masterFilename));
    validateMaster({ filename: masterFilename, contentType, buffer });
    let metadata;
    try { metadata = await sharp(buffer, { limitInputPixels: 64_000_000 }).rotate().metadata(); }
    catch { throw new Error('Não foi possível ler a imagem mestre salva.'); }
    const { width, height } = metadata.autoOrient || metadata;
    const masterHeight = getMasterHeight(width, height);
    if (!masterHeight) throw new Error('A imagem mestre salva não segue o formato 3:4 ou 4:5.');
    let variants;
    try {
      variants = await Promise.all([
        createStoryVariant(buffer, masterHeight),
        createFeedVariant(buffer, masterHeight),
        createIndoorVariant(buffer, masterHeight),
      ]);
    } catch { throw new Error('Não foi possível regenerar os formatos do tema.'); }
    const wallpaperName = basename.replace(/\.png$/i, '-wallpaper.png');
    await writeAtomically([
      { filePath: path.join(directories.stories, basename), buffer: variants[0] },
      { filePath: path.join(directories.stories, wallpaperName), buffer: variants[0] },
      { filePath: path.join(directories.feed, basename), buffer: variants[1] },
      { filePath: path.join(directories['indoor-h'], basename), buffer: variants[2] },
      { filePath: path.join(directories['indoor-h'], wallpaperName), buffer: variants[2] },
    ]);
    return { arquivo: basename, regenerated: true };
  }

  return { add, remove, regenerate };
}
