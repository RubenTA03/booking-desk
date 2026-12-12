// Tiny translation system: a context with the current language and a t('section.key', { vars }) function.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DICTIONARIES, lookup, translate } from './translate.js';
import en from './en.js';
import { seedText, tagLabel } from './seedText.js';
import { OFFICE } from '../../../shared/rules.js';

export { DICTIONARIES, translate };
const STORAGE_KEY = 'bookingdesk.lang';
const I18nContext = createContext(null);

function initialLang() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved && DICTIONARIES[saved]) return saved;
  return navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

const ruleVars = {
  open: `${String(OFFICE.openHour).padStart(2, '0')}:00`,
  close: `${OFFICE.closeHour}:00`,
  days: OFFICE.maxAdvanceDays,
  weeks: OFFICE.maxRepeatWeeks,
};

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(initialLang);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const setLang = useCallback((next) => {
    localStorage.setItem(STORAGE_KEY, next);
    setLangState(next);
  }, []);
  const value = useMemo(() => {
    const t = (key, vars) => translate(lang, key, vars);
    return {
      lang,
      setLang,
      t,
      /** Demo-data text (names, places, titles) in the interface language. */
      tx: (text) => seedText(lang, text),
      /** Feature tag label in the interface language. */
      tag: (tag) => tagLabel(lang, tag),
      /** '1 person' / '5 people'. */
      people: (n) => t('common.people', { n }),
      locale: lang === 'es' ? 'es-ES' : 'en-GB',
      /** Message for a field error code, e.g. OUTSIDE_HOURS -> "Outside office hours (08:00–20:00)." */
      fieldError: (code) => (code ? translate(lang, `errors.fields.${code}`, ruleVars) : ''),
      /** Message for any error thrown by the api module. */
      errorText: (err) => {
        if (!err) return '';
        if (err.code === 'NETWORK') return t('errors.network');
        if (err.code === 'RATE_LIMITED') {
          return t('errors.codes.RATE_LIMITED', { minutes: Math.max(1, Math.ceil((err.details?.retryAfterSeconds ?? 60) / 60)) });
        }
        if (err.code === 'BOOKING_LIMIT') return t('errors.codes.BOOKING_LIMIT', { limit: err.details?.limit ?? '' });
        const known = lookup(DICTIONARIES[lang], `errors.codes.${err.code}`);
        return known ? t(`errors.codes.${err.code}`) : t('errors.generic');
      },
      ruleVars,
    };
  }, [lang, setLang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}
