// Pure translation helpers (no React), so the unit tests can use them too.
import en from './en.js';
import es from './es.js';

export const DICTIONARIES = { en, es };

// Keys are dotted paths ('errors.codes.NOT_FOUND'). A leaf name may itself contain dots
// ('admin.actions.auth.login'), so at every level the longest matching name wins.
export function lookup(dict, key) {
  if (dict === undefined || dict === null) return undefined;
  if (key === '') return dict;
  if (typeof dict !== 'object') return undefined;
  const parts = key.split('.');
  for (let n = parts.length; n >= 1; n -= 1) {
    const head = parts.slice(0, n).join('.');
    if (Object.hasOwn(dict, head)) {
      const found = lookup(dict[head], parts.slice(n).join('.'));
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

export function translate(lang, key, vars = {}) {
  let text = lookup(DICTIONARIES[lang], key) ?? lookup(en, key);
  if (typeof text !== 'string') return key;
  // 'one form|other form': the first is used when n is 1 (plurals).
  if (text.includes('|')) { const forms = text.split('|'); text = Number(vars.n) === 1 ? forms[0] : forms[forms.length - 1]; }
  for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, String(value));
  return text;
}

