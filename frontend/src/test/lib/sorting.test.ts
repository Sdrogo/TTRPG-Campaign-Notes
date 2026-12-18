import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../../i18n';
import { compareNames } from '../../lib/sorting';

const sorted = (names: string[]) => [...names].sort(compareNames);

describe('compareNames', () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    await setLanguage('it');
  });

  it('orders numbers inside a name by value', () => {
    expect(sorted(['Capitolo 10', 'Capitolo 6', 'Capitolo 2', 'Capitolo 11', 'Capitolo 9'])).toEqual([
      'Capitolo 2',
      'Capitolo 6',
      'Capitolo 9',
      'Capitolo 10',
      'Capitolo 11',
    ]);
  });

  it('compares every number run in a name', () => {
    expect(sorted(['Atto 2 - Capitolo 10', 'Atto 10 - Capitolo 1', 'Atto 2 - Capitolo 9'])).toEqual([
      'Atto 2 - Capitolo 9',
      'Atto 2 - Capitolo 10',
      'Atto 10 - Capitolo 1',
    ]);
  });

  it('treats leading zeros as the value', () => {
    expect(compareNames('Capitolo 02', 'Capitolo 2')).toBe(0);
    expect(compareNames('Capitolo 02', 'Capitolo 10')).toBeLessThan(0);
  });

  it('ignores case and accents as before', () => {
    expect(compareNames('città', 'CITTA')).toBe(0);
    expect(sorted(['Zanna', 'Città', 'alfa'])).toEqual(['alfa', 'Città', 'Zanna']);
  });

  it('follows a language switch instead of keeping the first collator', async () => {
    const spy = vi.spyOn(Intl, 'Collator');
    await setLanguage('it');
    compareNames('a', 'b');
    compareNames('a', 'b');
    await setLanguage('en');
    compareNames('a', 'b');
    const locales = spy.mock.calls.map((call) => call[0]);
    expect(locales).toContain('en');
    expect(locales.filter((locale) => locale === 'it').length).toBeLessThanOrEqual(1);
  });
});
