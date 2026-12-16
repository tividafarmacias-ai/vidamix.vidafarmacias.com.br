import { badRequest } from '../../http/errors.mjs';

const fields = Object.freeze({
  address: { column: 'endereco', limit: 255 },
  openingHours: { column: 'horarios_funcionamento', limit: 1500, multiline: true },
  instagram: { column: 'instagram', limit: 255 },
  facebook: { column: 'facebook', limit: 255 },
  whatsapp: { column: 'whatsapp', limit: 40 },
});

function normalizedValue(value, { limit, multiline = false }, field) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw badRequest(`O campo ${field} precisa ser texto.`);
  const normalized = value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  const safeValue = multiline ? normalized : normalized.replace(/\s+/g, ' ');
  if ([...safeValue].length > limit) throw badRequest(`O campo ${field} pode ter atÃ© ${limit} caracteres.`);
  return safeValue;
}

export function normalizeStoreProfile(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw badRequest('Informe os dados da loja.');
  }
  return Object.fromEntries(Object.entries(fields).map(([key, options]) => [
    key, normalizedValue(value[key], options, options.column),
  ]));
}

export function createStoreProfileService({ users }) {
  return {
    get(userId) {
      return users.getStoreProfile(userId);
    },
    async update(userId, value) {
      const profile = normalizeStoreProfile(value);
      return users.updateStoreProfile(userId, profile);
    },
  };
}
