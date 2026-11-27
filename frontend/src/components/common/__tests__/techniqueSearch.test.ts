import { describe, it, expect } from 'vitest';
import { matchesSearch } from '../techniqueSearch';

const phishing = { name: 'Phishing', external_id: 'T1566' };

describe('matchesSearch', () => {
  it('finds a technique by its name or ID, ignoring case', () => {
    expect(['phish', 'PHISHING', 't1566', '156'].map((query) => matchesSearch(phishing, query))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(matchesSearch(phishing, 'spear')).toBe(false);
  });

  it('finds every technique while nothing is typed', () => {
    expect(matchesSearch(phishing, '')).toBe(true);
  });
});
