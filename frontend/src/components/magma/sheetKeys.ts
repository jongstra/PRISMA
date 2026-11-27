// Moving between the cells of a sheet with the keyboard: the arrows, Enter and Shift+Enter, Tab and Shift+Tab (see
// cellNavigation.ts). An open search field keeps its keys. Enter in the last row saves and keeps the cursor; Tab after
// the last cell leaves the sheet. Shift+arrows grow the selection (the cursor stays); a plain arrow ends it, as in a
// spreadsheet.

import { growDirection, keyDirection, nextCell, type FieldState } from './cellNavigation';
import { cellAt, type SheetGrid } from './sheetGrid';
import { isMultiline } from './useCaseColumns';
import type { SheetSelection } from './useCellSelection';
import type { SheetFocus } from './useSheetFocus';

/** The keydown handler of a sheet. */
export function sheetKeydown(grid: SheetGrid, selection: SheetSelection, focus: SheetFocus) {
  return (event: KeyboardEvent) => {
    const at = cellAt(event);
    if (!at) {
      return;
    }
    const { cell, target } = at;
    const column = grid.columnOf.value.get(cell.field);
    const text =
      target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && target.type === 'text');
    const state: FieldState = text
      ? {
          kind: column && isMultiline(column) ? 'multiline' : 'text',
          start: target.selectionStart ?? 0,
          end: target.selectionEnd ?? 0,
          length: target.value.length,
        }
      : { kind: 'other', start: 0, end: 0, length: 0 };
    const growing = growDirection(event, state);
    if (growing) {
      event.preventDefault();
      const corner = selection.grow(cell, growing);
      if (corner) {
        focus.scrollToCell(corner);
      }
      return;
    }
    const direction = keyDirection(event, state);
    if (!direction) {
      return;
    }
    if (event.key.startsWith('Arrow')) {
      selection.clear();
    }
    const uids = grid.rows.value.map((useCase) => useCase.uid);
    const fields: string[] = grid.columns.value.map((each) => each.field);
    const next = nextCell(
      { row: uids.indexOf(cell.uid), column: fields.indexOf(cell.field) },
      direction,
      { rows: uids.length, columns: fields.length },
      (row, index) => !!focus.focusableField({ uid: uids[row]!, field: fields[index]! }),
    );
    if (next) {
      event.preventDefault();
      focus.focusCell({ uid: uids[next.row]!, field: fields[next.column]! });
    } else if (event.key === 'Enter' && text) {
      event.preventDefault();
      target.blur(); // saved (an ID is renamed), and the next typing is a new undo step
      focus.focusCell(cell);
    }
  };
}
