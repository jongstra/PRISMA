// The texts that the controls of the DeTT&CT page show: the values at the top right of the slider boxes, and what the
// platforms filter lets through (see AttackView.vue); and which techniques the minimum total occurrence lets through.

/** The selected visibility range, in whole percentages: '0 – 100'. */
export function visibilityRangeText(minRatio: number, maxRatio: number): string {
  return `${Math.round(minRatio * 100)} – ${Math.round(maxRatio * 100)}`;
}

const OCCURRENCE_LEVELS = ['Low', 'Medium', 'High', 'Very High'];
// Per level, the techniques it shows: those above this place in the order of total occurrence (0 is the least used
// technique, 1 the most used), so all of them at Low.
const OCCURRENCE_MINIMUMS = [-Infinity, 0.25, 0.5, 0.75];
const levelIndex = (value: number) => Math.min(Math.max(Math.round(value), 0), OCCURRENCE_LEVELS.length - 1);

/** The name of a level of the minimum total occurrence slider (0 to 3). */
export function occurrenceLevel(value: number): string {
  return OCCURRENCE_LEVELS[levelIndex(value)]!;
}

/**
 * Whether a level of the minimum total occurrence slider (0 to 3) shows a technique, by its place in the order of total
 * occurrence (occurrence_total_order_normalized): Low shows every technique, Medium, High and Very High those above 0.25,
 * 0.5 and 0.75.
 */
export function usedOftenEnough(orderNormalized: number, level: number): boolean {
  return orderNormalized > OCCURRENCE_MINIMUMS[levelIndex(level)]!;
}

/** What a filter lets through: 'All platforms', '3 of 11 platforms' or 'No platforms'. */
export function filterSummary(active: number, total: number, noun: string): string {
  if (active === total) {
    return `All ${noun}`;
  }
  return active === 0 ? `No ${noun}` : `${active} of ${total} ${noun}`;
}
