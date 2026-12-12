// Small input validators used by the shared service. Each one returns { value } or { error: CODE }.
// Error codes (not sentences) travel to the client, which translates them into English or Spanish.

export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

export function text(value, { min = 0, max = 200, required = false, trim = true } = {}) {
  if (value === undefined || value === null || value === '') {
    return required ? { error: 'REQUIRED' } : { value: '' };
  }
  if (typeof value !== 'string') return { error: 'INVALID_TYPE' };
  const v = trim ? value.trim() : value;
  if (required && v.length === 0) return { error: 'REQUIRED' };
  if (v.length < min) return { error: 'TOO_SHORT' };
  if (v.length > max) return { error: 'TOO_LONG_TEXT' };
  return { value: v };
}

export function email(value) {
  const r = text(value, { required: true, max: 254 });
  if (r.error) return r;
  const v = r.value.toLowerCase();
  return EMAIL_RE.test(v) ? { value: v } : { error: 'INVALID_EMAIL' };
}

export function password(value) {
  if (typeof value !== 'string' || value.length === 0) return { error: 'REQUIRED' };
  if (value.length < 8) return { error: 'PASSWORD_TOO_SHORT' };
  if (value.length > 128) return { error: 'TOO_LONG_TEXT' };
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return { error: 'PASSWORD_TOO_WEAK' };
  return { value };
}

export function integer(value, { min = -Infinity, max = Infinity, required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    return required ? { error: 'REQUIRED' } : { value: undefined };
  }
  const n = typeof value === 'string' && /^-?\d+$/.test(value.trim()) ? Number(value) : value;
  if (!Number.isInteger(n)) return { error: 'INVALID_NUMBER' };
  if (n < min || n > max) return { error: 'OUT_OF_RANGE' };
  return { value: n };
}

export function oneOf(value, options, { required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    return required ? { error: 'REQUIRED' } : { value: undefined };
  }
  return options.includes(value) ? { value } : { error: 'INVALID_OPTION' };
}

export function bool(value, { required = false } = {}) {
  if (value === undefined || value === null) return required ? { error: 'REQUIRED' } : { value: undefined };
  if (typeof value === 'boolean') return { value };
  if (value === 'true' || value === '1') return { value: true };
  if (value === 'false' || value === '0') return { value: false };
  return { error: 'INVALID_TYPE' };
}

export function tags(value) {
  if (value === undefined || value === null) return { value: [] };
  if (!Array.isArray(value)) return { error: 'INVALID_TYPE' };
  if (value.length > 12) return { error: 'TOO_MANY' };
  const out = [];
  for (const t of value) {
    if (typeof t !== 'string') return { error: 'INVALID_TYPE' };
    const v = t.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9 -]{0,23}$/.test(v)) return { error: 'INVALID_TAG' };
    if (!out.includes(v)) out.push(v);
  }
  return { value: out };
}

/**
 * Runs a map of { field: () => result } validators and collects the errors.
 * Unknown fields in the input are simply ignored (never copied into the database).
 */
export function collect(checks) {
  const values = {};
  const errors = {};
  for (const [field, run] of Object.entries(checks)) {
    const r = run();
    if (r.error) errors[field] = r.error;
    else if (r.value !== undefined) values[field] = r.value;
  }
  return { values, errors, ok: Object.keys(errors).length === 0 };
}

/** Rejects anything that is not a plain JSON object (arrays, strings, null...). */
export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
