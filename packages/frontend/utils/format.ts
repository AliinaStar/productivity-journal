import type { TFunction } from 'i18next';

/** BCP 47 locale for `toLocale*String` calls, derived from the UI language. */
export function dateLocale(lng: string): string {
  return lng === 'uk' ? 'uk-UA' : 'en-US';
}

/**
 * An average score with one decimal, using the UI language's decimal separator ('4.2' / '4,2').
 * Rounds with `toFixed` (as before) rather than Intl, whose rounding mode can differ per engine.
 */
export function formatScore(value: number, lng: string): string {
  const fixed = value.toFixed(1);
  return lng === 'uk' ? fixed.replace('.', ',') : fixed;
}

// The report pipeline returns the tone as a fixed English word (a Literal in the
// backend schema), whatever language the report itself is written in. Map it to a
// translation key so the label follows the UI language.
const TONE_KEYS: Record<string, string> = {
  Scattered: 'scattered',
  Drifting: 'drifting',
  Steady: 'steady',
  Focused: 'focused',
  Driven: 'driven',
  Energized: 'energized',
  'In flow': 'inFlow',
};

/** Localized tone word; an unknown word is shown as is. */
export function toneLabel(word: string, t: TFunction): string {
  const key = TONE_KEYS[word];
  return key ? t(`report.tones.${key}`) : word;
}

/** Localized quarter label for the backend's 'Q1'…'Q4' keys; anything else is shown as is. */
export function quarterLabel(label: string, t: TFunction): string {
  const m = /^Q([1-4])$/.exec(label);
  return m ? t('report.quarter', { n: m[1] }) : label;
}

/** Display name of a report language (stored in English) in the UI language. */
export function reportLanguageLabel(name: string, t: TFunction): string {
  if (!name) return name;
  return t(`reportLanguages.${name}`, { defaultValue: name });
}
