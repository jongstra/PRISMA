// The improvement potential of an L3 use case, split over visibility, implementation and effectiveness (each in its own
// colour): each part is in proportion to how far that score is from 100%. Used by the two improvement potential charts.
import { SCORE_COLORS } from '@/components/common/barColor';

export function potentialSegments(useCase: {
  visibility?: unknown;
  implementation?: unknown;
  effectiveness?: unknown;
  potential?: unknown;
}) {
  const scores = ['visibility', 'implementation', 'effectiveness'] as const;
  const gaps = scores.map((score) => 100 - (Number(useCase[score]) || 0));
  const missing = gaps.reduce((total, gap) => total + gap, 0);
  const scale = missing ? Number(useCase.potential ?? 100) / missing : 0;
  return scores.map((score, i) => ({ value: gaps[i]! * scale, color: SCORE_COLORS[score] }));
}

// The pink hint on an improvement potential bar: the three scores behind it, so the parts can be read as numbers.
export function potentialHint(useCase: { visibility?: unknown; implementation?: unknown; effectiveness?: unknown }) {
  const score = (value: unknown) => {
    const number = value === null || value === undefined || value === '' ? NaN : Number(value);
    return Number.isNaN(number) ? '–' : `${Number(number.toFixed(2))}%`;
  };
  return [
    `Visibility ${score(useCase.visibility)}`,
    `Implementation ${score(useCase.implementation)}`,
    `Effectiveness ${score(useCase.effectiveness)}`,
  ].join(' · ');
}
