// Locale-reactive Intl formatters: reading `locale.value` inside each call means Vue computed properties
// and templates re-run automatically whenever `setLocale()` switches the active language.
import { locale } from './index.js';

const formatters = new Map();

function cached(Kind, code, key, options) {
  const cacheKey = `${Kind.name}:${code}:${key}`;
  let fmt = formatters.get(cacheKey);
  if (!fmt) {
    fmt = new Kind(code, options);
    formatters.set(cacheKey, fmt);
  }
  return fmt;
}

export function formatNumber(value) {
  return cached(Intl.NumberFormat, locale.value, 'num').format(value);
}

export function formatClock(ms) {
  return cached(Intl.DateTimeFormat, locale.value, 'clock', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(ms);
}

export function formatDayAndTime(ms) {
  return cached(Intl.DateTimeFormat, locale.value, 'dayTime', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(ms);
}

export function formatMonthDay(ms) {
  return cached(Intl.DateTimeFormat, locale.value, 'monthDay', {
    month: 'long',
    day: 'numeric',
  }).format(ms);
}

export function formatMediumDateTime(ms) {
  return cached(Intl.DateTimeFormat, locale.value, 'mediumDateTime', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(ms);
}

// A short date and time: the year only when it isn't this one, seconds when asked for (to tell two apart).
export function formatShortDateTime(ms, { seconds = false } = {}) {
  const otherYear = new Date(ms).getFullYear() !== new Date().getFullYear();
  return cached(Intl.DateTimeFormat, locale.value, `shortDateTime:${otherYear}:${seconds}`, {
    month: 'short',
    day: 'numeric',
    ...(otherYear && { year: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
    ...(seconds && { second: '2-digit' }),
  }).format(ms);
}

// Names as one list in the language in use ("Base, Layer 1 and Vector 1").
export const formatList = (items) => cached(Intl.ListFormat, locale.value, 'list:conjunction', { type: 'conjunction' }).format(items);
