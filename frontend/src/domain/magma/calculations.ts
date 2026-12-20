// MaGMa 2.0 calculations (functional documentation, sections 3.1.2 and 3.3):
//
// - L3 (detection rule): weight = visibility × implementation × effectiveness (as percentages); potential = 100 − weight.
// - L2 and L1: visibility, implementation, effectiveness and weight are the averages over their child use cases (the
//   use cases on the level below, in the same domain, that list them as parent); potential = 100 − weight. Cumulative IN and THROUGH are the
//   permanent L1 use cases with ID IN and THR.
// - Risk of a business L1 use case = 100% − (cumulative IN weight × IN impact + cumulative THROUGH weight × THROUGH
//   impact + its own weight × OUT impact).
//
// All use cases are recalculated together: children before parents, then the risks. A change anywhere, for example
// under cumulative IN, therefore always reaches every value that depends on it.

import { indexChildren } from './hierarchy';

export interface MagmaUseCase {
  domain: string;
  level: number;
  id: string;
  uid?: string;
  parentIds?: string[] | unknown;
  permanent?: boolean;
  visibility?: number | string | null;
  implementation?: number | string | null;
  effectiveness?: number | string | null;
  weight?: number | null;
  potential?: number | null;
  inImpact?: number | string | null;
  thrImpact?: number | string | null;
  outImpact?: number | string | null;
  risk?: number;
}

type AveragedField = 'visibility' | 'implementation' | 'effectiveness' | 'weight';

/** A percentage (0-100, possibly typed in as text) as a fraction (0-1). Missing values, and text that is not a number
 * yet (a "." while typing), count as 0. */
const fraction = (value: unknown) => (Number(value) || 0) / 100;

/**
 * Mean percentage. Empty scores count as zero. Adding the smallest values first gives the same
 * floating-point result before and after the YAML export sorts rows by ID, without rounding inputs.
 */
export function average(values: unknown[]): number | null {
  if (!values.length) return null;
  const scores = values.map((value) => Number(value) || 0).sort((a, b) => a - b);
  return scores.reduce((sum, value) => sum + value, 0) / scores.length;
}

/** Recalculate the derived values (weight, potential, L1/L2 averages and L1 risk) of all use cases, in place. */
export function recalculateUseCases(useCases: MagmaUseCase[]): void {
  const useCasesByDomain = new Map<string, MagmaUseCase[]>();
  for (const useCase of useCases) {
    if (!useCasesByDomain.has(useCase.domain)) {
      useCasesByDomain.set(useCase.domain, []);
    }
    useCasesByDomain.get(useCase.domain)!.push(useCase);
  }
  for (const domainUseCases of useCasesByDomain.values()) {
    recalculateDomain(domainUseCases);
  }
}

function recalculateDomain(useCases: MagmaUseCase[]): void {
  const childrenOf = indexChildren(useCases);
  // Only links to the next level count, so three passes suffice even for a malformed hierarchy.
  for (const level of [3, 2, 1]) {
    for (const useCase of useCases) {
      if (useCase.level !== level) continue;
      if (level === 3) {
        useCase.weight =
          fraction(useCase.visibility) * fraction(useCase.implementation) * fraction(useCase.effectiveness) * 100;
      } else {
        const children = childrenOf(useCase);
        const childAverage = (field: AveragedField) => average(children.map((child) => child[field])) ?? 0;
        useCase.visibility = childAverage('visibility');
        useCase.implementation = childAverage('implementation');
        useCase.effectiveness = childAverage('effectiveness');
        useCase.weight = childAverage('weight');
      }
      useCase.potential = 100 - useCase.weight;
    }
  }

  // Risks of the business L1 use cases, now that cumulative IN and THROUGH are up to date.
  const cumulative = (id: string) => useCases.find((useCase) => useCase.permanent && useCase.id === id)?.weight ?? 0;
  const inWeight = cumulative('IN');
  const thrWeight = cumulative('THR');
  for (const useCase of useCases) {
    if (useCase.level === 1 && !useCase.permanent) {
      const inRisk = fraction(useCase.inImpact) * fraction(inWeight);
      const thrRisk = fraction(useCase.thrImpact) * fraction(thrWeight);
      const outRisk = fraction(useCase.outImpact) * fraction(useCase.weight);
      useCase.risk = Math.max(0, 1 - (inRisk + thrRisk + outRisk)) * 100;
    }
  }
}
