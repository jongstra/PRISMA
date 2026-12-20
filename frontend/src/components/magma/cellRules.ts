// How a cell of a sheet behaves, from the kind of its column (see useCaseColumns.ts): whether it can be changed, its
// state (the colour of the cell), what it sorts by, its text as shown and copied, and what a cut leaves in it.

import { visibilityFromTechnique, type UseCase } from '@/domain/magma/useCase';
import type { ChildCount } from '@/domain/magma/hierarchy';
import { impactsTotal } from '@/domain/magma/validation';
import { isEditable, type UseCaseColumn } from './useCaseColumns';
import type { SortValue } from './useCaseSort';

/** A value the sheet saves in a cell: a text (also for a percentage), the list of parent IDs, or the Override switch. */
export type CellValue = string | string[] | boolean;

/** The child counts of the use cases, by uid (see childCounts in domain/magma/hierarchy.ts). */
export type ChildCounts = Map<string, ChildCount>;

/** A percentage as a calculated cell shows it, with two decimals (null shows as 0.00, undefined as NaN). */
const shownPercentage = (value: unknown) => Number(value).toFixed(2);

/**
 * Whether a cell does not apply to its use case: the impacts and the risk of the permanent IN and THR. Their cells are
 * hatched in grey, like 'n/a' in the legends, and empty.
 */
const notApplicable = (useCase: UseCase, column: UseCaseColumn) =>
  !!useCase.permanent && ((column.kind === 'percentage' && !!column.impact) || column.kind === 'risk');

/**
 * Whether a cell is shown but cannot be changed: a visibility that comes from the rule's ATT&CK technique (unless it is
 * overridden), and the cells of the permanent IN and THR.
 */
export const isLocked = (useCase: UseCase, column: UseCaseColumn) =>
  column.kind === 'percentage' && column.fromTechnique ? visibilityFromTechnique(useCase) : !!useCase.permanent;

/** Whether the sheet can change a cell: a change, cut or paste skips the others. */
export const canChange = (useCase: UseCase, column: UseCaseColumn) =>
  isEditable(column) && !isLocked(useCase, column) && !notApplicable(useCase, column);

/** The IDs of the use cases of a domain, for the checks of a cell: how often each ID occurs, and the IDs on each level. */
export interface IdIndex {
  counts: Map<string, number>;
  onLevel: Map<number, Set<string>>;
}

/** How often each ID occurs among the use cases. */
export function countIds(useCases: { id: string }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { id } of useCases) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/**
 * The IDs of the use cases of a domain, indexed once per redraw rather than once per cell, so typing stays immediate in
 * a sheet of 1,000 rules.
 */
export function indexIds(useCases: UseCase[]): IdIndex {
  const onLevel = new Map<number, Set<string>>();
  for (const useCase of useCases) {
    onLevel.set(useCase.level, (onLevel.get(useCase.level) ?? new Set()).add(useCase.id));
  }
  return { counts: countIds(useCases), onLevel };
}

/**
 * The state of a cell, which its colour shows (see UseCaseTable.css): it does not apply (hatched in grey),
 * it needs attention (light red: impacts that do not add up to 100, a duplicate ID, a missing parent or one on the wrong
 * level), it is calculated or cannot be changed (yellow), or it is a normal cell.
 */
export type CellState = 'not-applicable' | 'needs-attention' | 'locked' | 'normal';

export function cellState(useCase: UseCase, column: UseCaseColumn, ids: IdIndex): CellState {
  if (notApplicable(useCase, column)) {
    return 'not-applicable';
  }
  if (column.kind === 'percentage' && column.impact) {
    return impactsTotal(useCase) === 100 ? 'normal' : 'needs-attention';
  }
  if (!isEditable(column) || isLocked(useCase, column)) {
    return 'locked';
  }
  if (column.kind === 'id') {
    return (ids.counts.get(useCase.id) ?? 0) <= 1 ? 'normal' : 'needs-attention';
  }
  if (column.kind === 'parent') {
    const parentLevel = ids.onLevel.get(useCase.level - 1);
    const parentIds = useCase.parentIds ?? [];
    const valid = parentIds.length > 0 && parentIds.every((id) => parentLevel?.has(id) ?? false);
    return valid ? 'normal' : 'needs-attention';
  }
  return 'normal';
}

const childCount = (useCase: UseCase, column: { of: keyof ChildCount }, counts: ChildCounts) =>
  counts.get(useCase.uid)?.[column.of] ?? 0;

// A parent or technique as text: its ID, or nothing for none.
const chosenId = (id: string | undefined) => (id && id !== 'none' ? id : '');

/** The value a cell sorts by (see useCaseSort.ts). */
export function sortValue(useCase: UseCase, column: UseCaseColumn, counts: ChildCounts): SortValue {
  switch (column.kind) {
    case 'count':
      return childCount(useCase, column, counts);
    case 'parent':
      return (useCase.parentIds ?? []).join(', ');
    case 'technique':
      return chosenId(useCase.attackTechniqueId);
    default:
      return useCase[column.field];
  }
}

/**
 * The text of a cell: what a text, percentage or calculated cell shows, and what a copy puts on the clipboard. A parent
 * or technique gives its ID, and a switch yes or no. Numbers keep a decimal point, as in the sheet and the saved files.
 */
export function cellText(useCase: UseCase, column: UseCaseColumn, counts: ChildCounts): string {
  if (notApplicable(useCase, column)) {
    return '';
  }
  switch (column.kind) {
    case 'id':
    case 'text':
      return String(useCase[column.field] ?? '');
    case 'percentage': {
      const value = useCase[column.field];
      // Small numbers from YAML may stringify as 1e-7. The editor accepts plain decimal notation.
      if (typeof value === 'number' && String(value).includes('e-')) {
        const [digits, power] = String(value).split('e-');
        return '0.' + '0'.repeat(Number(power) - 1) + digits!.replace('.', '');
      }
      return String(value ?? '');
    } // a number from a file is shown as text
    case 'parent':
      return (useCase.parentIds ?? []).filter(chosenId).join(', ');
    case 'technique':
      return chosenId(useCase.attackTechniqueId);
    case 'switch':
      return useCase.visibilityFromAttackTechniqueOverride ? 'yes' : 'no';
    case 'count':
      return String(childCount(useCase, column, counts));
    case 'calculated':
      return shownPercentage(useCase[column.field]);
    case 'risk':
      return shownPercentage(useCase.risk || 0);
  }
}

/**
 * What a cut leaves in a cell: an empty text or percentage, no parent or technique, the switch off. Null for a cell a
 * cut keeps: an ID cannot be empty, and the calculated cells cannot change.
 */
export function emptyValue(column: UseCaseColumn): CellValue | null {
  switch (column.kind) {
    case 'text':
    case 'percentage':
      return '';
    case 'parent':
      return ['none'];
    case 'technique':
      return 'none';
    case 'switch':
      return false;
    default:
      return null;
  }
}
