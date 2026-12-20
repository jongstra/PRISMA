import { describe, it, expect } from 'vitest';
import { potentialHint, potentialSegments } from '../potentialSegments';

describe('potentialSegments', () => {
  it('counts missing scores as zero and divides the full potential over the gaps', () => {
    const scores = { visibility: 60, effectiveness: 50, potential: 100 };
    const parts = potentialSegments(scores);
    expect(parts).toEqual(potentialSegments({ ...scores, implementation: 0 }));
    expect(parts.map((part) => Math.round(part.value))).toEqual([21, 53, 26]);
  });

  it('returns finite zero widths at full coverage', () => {
    const parts = potentialSegments({ visibility: 100, implementation: 100, effectiveness: 100, potential: 0 });
    expect(parts.map((part) => part.value)).toEqual([0, 0, 0]);
  });
});

describe('potentialHint', () => {
  it('gives the three scores behind an improvement potential bar', () => {
    expect(potentialHint({ visibility: 20, implementation: '50.00', effectiveness: 47.5 })).toBe(
      'Visibility 20% · Implementation 50% · Effectiveness 47.5%',
    );
  });

  it('shows a dash for a score that is missing', () => {
    expect(potentialHint({ visibility: null, implementation: 50, effectiveness: undefined })).toBe(
      'Visibility – · Implementation 50% · Effectiveness –',
    );
  });
});
