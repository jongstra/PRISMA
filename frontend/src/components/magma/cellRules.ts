// How a cell of a sheet behaves, from the kind of its column (see useCaseColumns.ts): whether it can be changed, what it
// sorts by, its text as shown and copied, and what a cut leaves in it.

import type { UseCase } from '@/stores/magma';
import type { ChildCount } from '@/domain/magma/hierarchy';
import { isEditable, type UseCaseColumn } from './useCaseColumns';
import type { SortValue } from './useCaseSort';

/** A value the sheet saves in a cell: a text (also for a percentage), the list of parent IDs, or the Override switch. */
export type CellValue = string | string[] | boolean;

/** The child counts of the use cases, by uid (see childCounts in domain/magma/hierarchy.ts). */
export type ChildCounts = Map<string, ChildCount>;

/** A percentage as a calculated cell shows it, with two decimals (null shows as 0.00, undefined as NaN). */
export const shownPercentage = (value: unknown) => Number(value).toFixed(2);

/**
 * Whether a cell does not apply to its use case: the impacts and the risk of the permanent IN and THR. Their cells are
 * hatched in grey, like 'n/a' in the legends, and empty.
 */
export const notApplicable = (useCase: UseCase, column: UseCaseColumn) =>
  !!useCase.permanent && ((column.kind === 'percentage' && !!column.impact) || column.kind === 'risk');

/**
 * Whether a cell is shown but cannot be changed: a visibility that comes from the rule's ATT&CK technique (unless it is
 * overridden), and the cells of the permanent IN and THR.
 */
export const isLocked = (useCase: UseCase, column: UseCaseColumn) =>
  column.kind === 'percentage' && column.fromTechnique
    ? !!useCase.visibilityFromAttackTechnique && !useCase.visibilityFromAttackTechniqueOverride
    : !!useCase.permanent;

/** Whether the sheet can change a cell: a change, cut or paste skips the others. */
export const canChange = (useCase: UseCase, column: UseCaseColumn) =>
  isEditable(column) && !isLocked(useCase, column) && !notApplicable(useCase, column);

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
    case 'percentage':
      return String(useCase[column.field] ?? ''); // a number from a file is shown as text
    case 'parent':
      return chosenId(useCase.parentIds?.[0]);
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
