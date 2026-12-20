// What the parts of a sheet share (UseCaseTable.vue and the use… composables next to it): which sheet it is, its rows in
// the order on the screen, its columns, the column of each field, and the child counts of the use cases; and how a cell
// is found.

import type { Ref } from 'vue';
import type { UseCase } from '@/domain/magma/useCase';
import type { SheetLevel } from '@/stores/magmaTabs';
import type { ChildCounts } from './cellRules';
import type { Cell } from './cellSelection';
import type { UseCaseColumn } from './useCaseColumns';

export interface SheetGrid {
  sheet: Ref<SheetLevel>;
  rows: Ref<UseCase[]>;
  columns: Ref<UseCaseColumn[]>;
  columnOf: Ref<Map<string, UseCaseColumn>>; // a selection and the cells name their columns by field
  childCounts: Ref<ChildCounts>;
}

/** The selector of a cell (its td has data-cell="uid:field"). */
export const cellSelector = (cell: Cell) => `[data-cell="${cell.uid}:${cell.field}"]`;

/**
 * The cell an event happened in, with the element it happened on; null outside the cells, and in an open search field,
 * which keeps its own keys, copy and paste.
 */
export function cellAt(event: Event): { cell: Cell; target: HTMLElement } | null {
  const target = event.target as HTMLElement;
  const cell = cellOf(target);
  return cell && !target.closest('.option-picker input') ? { cell, target } : null;
}

export function cellOf(element: Element | null): Cell | null {
  const place = element?.closest<HTMLElement>('td[data-cell]')?.dataset.cell;
  if (!place) return null;
  const [uid, field] = place.split(':') as [string, string];
  return { uid, field };
}
