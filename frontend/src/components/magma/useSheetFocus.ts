// The cursor in a sheet: finding a cell on the page, scrolling it into view and giving it the cursor, as in a
// spreadsheet (see UseCaseTable.vue).

import type { Ref } from 'vue';
import type { Cell } from './cellSelection';
import { cellSelector, type SheetGrid } from './sheetGrid';

export type SheetFocus = ReturnType<typeof useSheetFocus>;

export function useSheetFocus(scroll: Ref<HTMLElement | null>, grid: SheetGrid) {
  /** The td of a cell, or null when it is not on the sheet. */
  const cellElement = (cell: Cell) => scroll.value?.querySelector<HTMLElement>(cellSelector(cell)) ?? null;

  /**
   * Scrolls a cell into view. The browser only scrolls to a cell that is out of view; one under the frozen columns or
   * header counts as in view. Scrolled into view, it lands beside them (scroll-margin-left and scroll-padding-top, see
   * UseCaseTable.css); a frozen cell is always in view, so the sheet keeps its place.
   */
  const scrollToCell = (cell: Cell, behavior: ScrollBehavior = 'auto') =>
    cellElement(cell)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior });

  /**
   * The field of a cell that can take the cursor: a text, percentage, search field or switch that is not locked (a
   * calculated cell has none).
   */
  function focusableField(cell: Cell) {
    const place = cellSelector(cell);
    const field = scroll.value?.querySelector<HTMLElement>(
      `${place} > input, ${place} textarea, ${place} .option-picker .current, ${place} .override-toggle input`,
    );
    return field && !field.matches(':disabled') ? field : null;
  }

  /**
   * Gives a cell the cursor, as the active cell of a selection in a spreadsheet: in a text or percentage, its text is
   * selected, so typing replaces it; on a search field, typing starts a search and Delete or Backspace clears it; on a
   * switch, Space switches it. Says whether the cell could take the cursor: a calculated or locked cell cannot.
   */
  function focusCell(cell: Cell) {
    const field = focusableField(cell);
    if (!field) {
      return false;
    }
    field.focus();
    scrollToCell(cell);
    if ((field instanceof HTMLInputElement && field.type === 'text') || field instanceof HTMLTextAreaElement) {
      field.select();
    }
    return document.activeElement === field;
  }

  // The column last worked in: after a delete, the cursor goes to that column of the row that takes the deleted row's
  // place (see useSheetDelete.ts).
  let lastField = 'name';
  const rememberField = (cell: Cell) => {
    lastField = cell.field;
  };
  /** Gives the cursor to a row: in the column last worked in, or else in its first cell that can take it. */
  const focusInRow = (uid: string) =>
    focusCell({ uid, field: lastField }) ||
    grid.columns.value.some((column) => focusCell({ uid, field: column.field }));

  return { cellElement, scrollToCell, focusableField, focusCell, rememberField, focusInRow };
}
