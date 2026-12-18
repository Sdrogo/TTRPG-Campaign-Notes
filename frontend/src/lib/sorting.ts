import { currentLanguage } from '../i18n';

let cached: { language: string; collator: Intl.Collator } | null = null;

/** The UI language's collator: case and accents ignored, digit runs compared as numbers. */
function nameCollator(): Intl.Collator {
  const language = currentLanguage();
  // Rebuilt on a language switch, so the order follows the new language.
  if (cached?.language !== language) {
    cached = { language, collator: new Intl.Collator(language, { sensitivity: 'base', numeric: true }) };
  }
  return cached.collator;
}

/**
 * The one way names are ordered on screen (#473): in the UI language, case
 * and accents ignored, numbers in reading order ("Capitolo 2" before
 * "Capitolo 10"; "Capitolo 02" equals "Capitolo 2").
 */
export function compareNames(a: string, b: string): number {
  return nameCollator().compare(a, b);
}
