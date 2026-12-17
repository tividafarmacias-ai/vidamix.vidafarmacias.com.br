import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileVersion } from '../../http/file-version.mjs';

const LAYOUTS = Object.freeze(['one', 'three', 'six']);
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const EXTENSION_BY_CONTENT_TYPE = Object.freeze({
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
});
const IMAGE_EXTENSIONS = new Set([...Object.values(EXTENSION_BY_CONTENT_TYPE), '.jpeg']);

function safeFileExtension(file) {
  const extension = path.extname(String(file?.filename || '')).toLowerCase()
    || EXTENSION_BY_CONTENT_TYPE[String(file?.contentType || '').toLowerCase()];
  if (!IMAGE_EXTENSIONS.has(extension) || !Object.hasOwn(EXTENSION_BY_CONTENT_TYPE, String(file?.contentType || '').toLowerCase())) {
    throw new Error('Use imagens PNG, JPG, JPEG ou WEBP para os três layouts.');
  }
  if (!file.buffer?.length || file.buffer.length > MAX_IMAGE_BYTES) throw new Error('Cada imagem deve ter até 20 MB.');
  return extension;
}

function themeMetadataName(id) { return `theme-${id}.json`; }

function isSafeThemeFile(id, layout, fileName) {
  if (typeof fileName !== 'string' || path.basename(fileName) !== fileName || fileName.includes('\\')) return false;
  return fileName.startsWith(`${id}-${layout}.`) && IMAGE_EXTENSIONS.has(path.extname(fileName).toLowerCase());
}

function assetUrl(fileName, urlPrefix) {
  return `${urlPrefix}/${fileName.split('/').map(encodeURIComponent).join('/')}`;
}

async function createAsset(directory, fileName, urlPrefix) {
  const info = await fs.stat(path.join(directory, fileName));
  if (!info.isFile()) return null;
  const version = fileVersion(info);
  const url = `${assetUrl(fileName, urlPrefix)}?v=${version}`;
  return {
    arquivo: fileName,
    url,
    thumbnail_url: `${url}&variant=thumb-v1`,
    preview_url: `${url}&variant=render-v1`,
  };
}

export function createPrecificadorThemeService({ directory, urlPrefix = '/precificador-backgrounds' }) {
  async function listThemes() {
    let entries;
    try { entries = await fs.readdir(directory, { withFileTypes: true }); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }

    const files = new Set(entries.filter(entry => entry.isFile()).map(entry => entry.name));
    const metadataFiles = entries.filter(entry => entry.isFile() && /^theme-[0-9a-f-]{36}\.json$/i.test(entry.name));
    const themes = await Promise.all(metadataFiles.map(async entry => {
      try {
        const metadata = JSON.parse(await fs.readFile(path.join(directory, entry.name), 'utf8'));
        const id = entry.name.slice('theme-'.length, -'.json'.length);
        if (metadata.id !== id || typeof metadata.name !== 'string' || !metadata.name.trim()) return null;
        const assets = await Promise.all(LAYOUTS.map(async layout => {
          const fileName = metadata.files?.[layout];
          if (!isSafeThemeFile(id, layout, fileName) || !files.has(fileName)) return null;
          try { return [layout, await createAsset(directory, fileName, urlPrefix)]; }
          catch (error) { if (error.code === 'ENOENT') return null; throw error; }
        }));
        if (assets.some(([, asset]) => !asset)) return null;
        return { id, nome: metadata.name.trim().slice(0, 80), layouts: Object.fromEntries(assets) };
      } catch { return null; }
    }));
    return themes.filter(Boolean).sort((first, second) => first.nome.localeCompare(second.nome, 'pt-BR'));
  }

  async function addTheme({ name, files = {} }) {
    const label = String(name || '').trim().slice(0, 80);
    if (!label) throw new Error('Informe um nome para o tema.');
    const extensions = Object.fromEntries(LAYOUTS.map(layout => [layout, safeFileExtension(files[layout])]));
    const id = randomUUID();
    const storedFiles = Object.fromEntries(LAYOUTS.map(layout => [layout, `${id}-${layout}${extensions[layout]}`]));
    const metadata = { id, name: label, files: storedFiles };
    await fs.mkdir(directory, { recursive: true });
    const written = [];
    try {
      for (const layout of LAYOUTS) {
        const fileName = storedFiles[layout];
        await fs.writeFile(path.join(directory, fileName), files[layout].buffer, { flag: 'wx' });
        written.push(fileName);
      }
      await fs.writeFile(path.join(directory, themeMetadataName(id)), JSON.stringify(metadata, null, 2), { flag: 'wx' });
    } catch (error) {
      await Promise.all([...written, themeMetadataName(id)].map(fileName => fs.unlink(path.join(directory, fileName)).catch(() => {})));
      throw error;
    }
    return { id, nome: label, layouts: storedFiles };
  }

  async function removeTheme(id) {
    if (!/^[0-9a-f-]{36}$/i.test(String(id))) return false;
    const metadataPath = path.join(directory, themeMetadataName(id));
    let metadata;
    try { metadata = JSON.parse(await fs.readFile(metadataPath, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return false; throw new Error('O tema não pôde ser removido.'); }
    if (metadata.id !== id) return false;
    const managedFiles = LAYOUTS.map(layout => metadata.files?.[layout]).filter((fileName, index) => isSafeThemeFile(id, LAYOUTS[index], fileName));
    await Promise.all([...managedFiles, themeMetadataName(id)].map(fileName => fs.unlink(path.join(directory, fileName)).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    })));
    return true;
  }

  return { listThemes, addTheme, removeTheme };
}
