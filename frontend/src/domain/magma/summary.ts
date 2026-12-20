// The numbers on the MaGMa page's Summary tab. The business risks are the L1 use cases other than cumulative IN and
// THROUGH (the permanent ones); their risk score is how poorly detection covers an attack, higher is worse
// (see calculations.ts).

/** The business risks, the highest risk first; equal risks in the order of their IDs. */
export function businessRisks<T extends { id: string; permanent?: boolean; risk?: number }>(l1UseCases: T[]): T[] {
  return l1UseCases
    .filter((useCase) => !useCase.permanent)
    .sort((a, b) => (b.risk ?? 0) - (a.risk ?? 0) || a.id.localeCompare(b.id, undefined, { numeric: true }));
}

/** Cumulative IN and THROUGH, in that order, as far as they exist. */
export function cumulativeUseCases<T extends { id: string; permanent?: boolean }>(l1UseCases: T[]): T[] {
  return ['IN', 'THR'].flatMap((id) => l1UseCases.filter((useCase) => useCase.permanent && useCase.id === id));
}
