// Phosphor's i18n subsystem: locale switching, fallback to English, HTML document attributes
// synchronization, and reactive Intl formatters.
import { readFileSync } from 'node:fs';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  i18n,
  setLocale,
  matchLocale,
  syncDocumentLocale,
  locale,
  t,
  SUPPORTED_LOCALES,
  LOCALE_STORAGE_KEY,
} from '@/i18n/index.js';
import {
  formatNumber,
  formatClock,
  formatAgo,
} from '@/i18n/format.js';

describe('i18n subsystem', () => {
  beforeEach(async () => {
    globalThis.localStorage?.clear?.();
    await setLocale('en', { persist: false });
  });

  afterEach(async () => {
    await setLocale('en', { persist: false });
    vi.restoreAllMocks();
  });

  test('defaults to en and translates common keys', () => {
    expect(locale.value).toBe('en');
    expect(t('common.cancel')).toBe('Cancel');
    expect(t('common.untitled')).toBe('Untitled');
  });

  test('matchLocale matches exact and prefix codes', () => {
    expect(matchLocale('en')).toBe('en');
    expect(matchLocale('en-US')).toBe('en');
    expect(matchLocale('EN-GB')).toBe('en');
    expect(matchLocale('fr')).toBe('fr');
    expect(matchLocale('fr-FR')).toBe('fr');
    expect(matchLocale('FR-CA')).toBe('fr');
    expect(matchLocale('de-DE')).toBe(null);
    expect(matchLocale(null)).toBe(null);
  });

  test('loads French locale and translates keys', async () => {
    const active = await setLocale('fr', { persist: false });
    expect(active).toBe('fr');
    expect(locale.value).toBe('fr');
    expect(t('common.cancel')).toBe('Annuler');
    expect(t('tools.pencil.title')).toBe('Crayon');
    expect(t('toolbar.bake')).toBe('Figer');
  });

  test('every supported locale has exactly the keys en.json has', () => {
    // Read from disk: importing the JSON through Vite gives vue-i18n's compiled messages, not the strings.
    const messages = (code) => JSON.parse(readFileSync(`src/i18n/locales/${code}.json`, 'utf8'));
    const keys = (obj, prefix = '') => Object.entries(obj).flatMap(([k, v]) => (
      v && typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
    const english = keys(messages('en')).sort();
    for (const { code } of SUPPORTED_LOCALES) expect(keys(messages(code)).sort(), code).toEqual(english);
  });

  test('setLocale takes a tag to its listed locale, and an unknown one to en', async () => {
    expect(await setLocale('fr-CA', { persist: false })).toBe('fr');
    expect(locale.value).toBe('fr');
    const result = await setLocale('nonexistent', { persist: false });
    expect(result).toBe('en');
    expect(locale.value).toBe('en');
  });

  test('a locale missing a key falls back to en for it', () => {
    i18n.global.setLocaleMessage('es-test', {
      common: { cancel: 'Cancelar' },
      app: { meta: { title: 'Phosphor en Español' } },
    });
    locale.value = 'es-test';
    expect(t('common.cancel')).toBe('Cancelar');
    expect(t('common.untitled')).toBe('Untitled');
  });

  test('setLocale persists to localStorage when persist is true', async () => {
    const mockStorage = new Map();
    const storageObj = {
      getItem: (k) => mockStorage.get(k) ?? null,
      setItem: (k, v) => mockStorage.set(k, String(v)),
      removeItem: (k) => mockStorage.delete(k),
      clear: () => mockStorage.clear(),
    };
    const origStorage = globalThis.localStorage;
    globalThis.localStorage = storageObj;

    try {
      await setLocale('fr', { persist: true });
      expect(storageObj.getItem(LOCALE_STORAGE_KEY)).toBe('fr');
    } finally {
      globalThis.localStorage = origStorage;
    }
  });

  test('syncDocumentLocale updates document lang, dir, and title', () => {
    const origDoc = globalThis.document;
    const mockDoc = {
      documentElement: { lang: '', dir: '' },
      title: '',
    };
    globalThis.document = mockDoc;
    const entry = { code: 'ar-test', label: 'العربية (Test)', dir: 'rtl' };
    SUPPORTED_LOCALES.push(entry);

    try {
      i18n.global.setLocaleMessage('ar-test', {
        app: { meta: { title: 'عنوان تجريبي' } },
      });

      locale.value = 'ar-test';
      syncDocumentLocale('ar-test');

      expect(mockDoc.documentElement.lang).toBe('ar-test');
      expect(mockDoc.documentElement.dir).toBe('rtl');
      expect(mockDoc.title).toBe('عنوان تجريبي');
    } finally {
      globalThis.document = origDoc;
      SUPPORTED_LOCALES.splice(SUPPORTED_LOCALES.indexOf(entry), 1);
    }
  });

  // The project menu's versions: short, by the largest whole unit.
  test('how long ago is short: secs, mins, hrs and days, one each singular', () => {
    const now = 10 * 86400e3, ago = (ms) => formatAgo(now - ms, now);
    expect([ago(40e3), ago(1e3), ago(0), ago(18 * 60e3), ago(3600e3), ago(3 * 3600e3), ago(2 * 86400e3), ago(86400e3)])
      .toEqual(['40 secs ago', '1 sec ago', '1 sec ago', '18 mins ago', '1 hr ago', '3 hrs ago', '2 days ago', '1 day ago']);
  });

  test('reactive Intl formatters adapt to active locale', async () => {
    await setLocale('en', { persist: false });
    const enNum = formatNumber(1234567);
    expect(enNum).toBe('1,234,567');

    i18n.global.setLocaleMessage('de-test', {});
    locale.value = 'de-test';
    const deNum = formatNumber(1234567);
    // German uses '.' or non-breaking space as thousands separator
    expect(deNum).toMatch(/1[.\s]234[.\s]567/);

    await setLocale('en', { persist: false });
    const ts = new Date(2026, 10, 2, 14, 5).getTime();
    const clockStr = formatClock(ts);
    expect(clockStr).toMatch(/2:05\s*PM/i);
  });
});
