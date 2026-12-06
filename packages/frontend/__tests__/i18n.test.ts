/**
 * Every UI string must exist in both shipped locales. A key added to only one
 * file silently falls back to English (or shows the raw key), so these tests
 * keep en.json and uk.json in lockstep.
 */
import i18next from 'i18next';
import en from '@/i18n/locales/en.json';
import uk from '@/i18n/locales/uk.json';
import { REPORT_LANGUAGES } from '@/utils/reportLanguages';
import { formatScore, quarterLabel, reportLanguageLabel, toneLabel } from '@/utils/format';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === 'string') out.set(prefix + key, value);
    else for (const [k, v] of flatten(value, `${prefix}${key}.`)) out.set(k, v);
  }
  return out;
}

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
const LOCALES = { en: flatten(en as Tree), uk: flatten(uk as Tree) };

/** Keys with i18next plural suffixes folded into their base key. */
function baseKeys(keys: Map<string, string>): Set<string> {
  return new Set([...keys.keys()].map(k => k.replace(PLURAL_SUFFIX, '')));
}

/** Base keys that are pluralised (have at least one suffixed form). */
function pluralBases(keys: Map<string, string>): Set<string> {
  return new Set([...keys.keys()].filter(k => PLURAL_SUFFIX.test(k)).map(k => k.replace(PLURAL_SUFFIX, '')));
}

function placeholders(value: string): string[] {
  return [...value.matchAll(/{{\s*(\w+)\s*}}/g)].map(m => m[1]).sort();
}

describe('locale files', () => {
  it('have the same keys in en and uk (plural forms aside)', () => {
    const enKeys = baseKeys(LOCALES.en);
    const ukKeys = baseKeys(LOCALES.uk);
    expect([...enKeys].filter(k => !ukKeys.has(k))).toEqual([]);
    expect([...ukKeys].filter(k => !enKeys.has(k))).toEqual([]);
  });

  it('pluralise the same keys in en and uk', () => {
    expect([...pluralBases(LOCALES.uk)].sort()).toEqual([...pluralBases(LOCALES.en)].sort());
  });

  it.each(Object.keys(LOCALES) as (keyof typeof LOCALES)[])(
    'has every plural category %s needs',
    lng => {
      const keys = LOCALES[lng];
      const categories = new Intl.PluralRules(lng).resolvedOptions().pluralCategories;
      const missing: string[] = [];
      for (const base of pluralBases(keys)) {
        for (const cat of categories) if (!keys.has(`${base}_${cat}`)) missing.push(`${base}_${cat}`);
      }
      expect(missing).toEqual([]);
    },
  );

  it('has no empty values', () => {
    for (const [lng, keys] of Object.entries(LOCALES)) {
      const empty = [...keys].filter(([, v]) => v.trim() === '').map(([k]) => `${lng}:${k}`);
      expect(empty).toEqual([]);
    }
  });

  it('uses the same {{placeholders}} in en and uk', () => {
    const mismatched: string[] = [];
    for (const [k, v] of LOCALES.uk) {
      // A plural form only Ukrainian has (_few, _many) is checked against the English _other.
      const counterpart = LOCALES.en.get(k) ?? LOCALES.en.get(k.replace(PLURAL_SUFFIX, '_other'));
      if (counterpart !== undefined && placeholders(counterpart).join() !== placeholders(v).join()) {
        mismatched.push(k);
      }
    }
    expect(mismatched).toEqual([]);
  });

  it('names every report language in both locales', () => {
    for (const keys of Object.values(LOCALES)) {
      expect(REPORT_LANGUAGES.filter(name => !keys.has(`reportLanguages.${name}`))).toEqual([]);
    }
  });
});

describe('report text helpers', () => {
  const i18n = i18next.createInstance();
  beforeAll(async () => {
    await i18n.init({
      resources: { en: { translation: en }, uk: { translation: uk } },
      lng: 'uk',
      fallbackLng: 'en',
      interpolation: { escapeValue: false },
    });
  });

  it('translates every tone word the backend can return', () => {
    // The Literal values of ToneAssessment.word in packages/backend/src/rag/schemas.py.
    const words = ['Scattered', 'Drifting', 'Steady', 'Focused', 'Driven', 'Energized', 'In flow'];
    for (const word of words) {
      const label = toneLabel(word, i18n.t);
      expect(label).not.toBe(word);
      expect(label).not.toMatch(/^report\./);
    }
    expect(toneLabel('Something new', i18n.t)).toBe('Something new');
  });

  it('formats quarter labels', () => {
    expect(quarterLabel('Q3', i18n.t)).toBe('3 кв.');
    expect(quarterLabel('H1', i18n.t)).toBe('H1');
  });

  it('shows report languages in the UI language and falls back to the stored name', () => {
    expect(reportLanguageLabel('Ukrainian', i18n.t)).toBe('Українська');
    expect(reportLanguageLabel('Klingon', i18n.t)).toBe('Klingon');
    expect(reportLanguageLabel('', i18n.t)).toBe('');
  });

  it('formats scores with the locale decimal separator', () => {
    expect(formatScore(4.25, 'en')).toBe('4.3');
    expect(formatScore(4, 'uk')).toBe('4,0');
  });

  it('rounds scores exactly like toFixed(1) in every language', () => {
    for (const v of [4.25, 3.35, 2.45, 1.05, 4.95, 3.333]) {
      expect(formatScore(v, 'en')).toBe(v.toFixed(1));
      expect(formatScore(v, 'uk')).toBe(v.toFixed(1).replace('.', ','));
    }
  });
});
