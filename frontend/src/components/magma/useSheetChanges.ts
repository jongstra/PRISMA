// Changes in the cells of a sheet (see UseCaseTable.vue). Each change first records an undo step (see recordStep in the
// store), described by what it changes; the changes in one cell make one step until the cell is left. A change in a
// selected cell goes to all selected cells of the same kind that can be changed.

import { notifyUndoable } from '@/components/common/notify';
import { magmaStore } from '@/stores/magma';
import type { UseCase } from '@/domain/magma/useCase';
import { canChange, cellText, type CellValue } from './cellRules';
import { typedPercentage } from './percentageInput';
import { undoShortcut } from './undoKeys';
import type { SheetGrid } from './sheetGrid';
import { oneLine, typedText } from './textFields';
import { isSingleLine, type UseCaseColumn } from './useCaseColumns';
import type { SheetSelection } from './useCellSelection';

export type SheetChanges = ReturnType<typeof useSheetChanges>;

/** A short message for a change in a sheet, with a button that undoes it, as the undo key does. */
export function notifySheetChange(title: string, detail?: string) {
  const magma = magmaStore();
  const step = magma.history.undo.at(-1);
  notifyUndoable(
    title,
    detail,
    () => {
      if (step && magma.history.undo.at(-1) === step) magma.undo();
    },
    undoShortcut(),
  );
}

// 'A', 'A and B', 'A, B and C'.
const listed = (items: string[]) =>
  items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0];

export function useSheetChanges(grid: SheetGrid, selection: SheetSelection) {
  const magma = magmaStore();

  // The cells a change in a cell goes to: when the cell is selected, all selected cells of the same kind (see
  // useCaseColumns.ts) that can be changed, otherwise only the cell itself.
  const changeTargets = (useCase: UseCase, column: UseCaseColumn): { useCase: UseCase; column: UseCaseColumn }[] => {
    const selected = selection.rows.value.includes(useCase.uid) && selection.columns.value.includes(column.field);
    const uids = selected ? selection.rows.value : [useCase.uid];
    const targetColumns = selected
      ? grid.columns.value.filter(
          (other) => selection.columns.value.includes(other.field) && other.kind === column.kind,
        )
      : [column];
    return uids.flatMap((uid) => {
      const target = magma.getUseCaseByUid(uid);
      return target
        ? targetColumns.filter((other) => canChange(target, other)).map((other) => ({ useCase: target, column: other }))
        : [];
    });
  };

  // Compare the values as the editor reads them. An unchanged paste must not consume Redo.
  const differs = (row: UseCase, column: UseCaseColumn, value: CellValue) => {
    if (column.kind === 'count') return false;
    const current = row[column.field];
    if (column.kind === 'percentage' && current != null && current !== '' && value !== '') {
      return Number(current) !== Number(value);
    }
    if (column.kind === 'parent') {
      const links = (ids: string[] = []) => ids.filter((id) => id && id !== 'none');
      return !Array.isArray(value) || JSON.stringify(links(row.parentIds)) !== JSON.stringify(links(value));
    }
    return (current ?? '') !== value;
  };

  const saveValue = (target: UseCase, column: UseCaseColumn, value: CellValue) => {
    magma.updateUseCase(target.uid, { [column.field]: value });
  };

  /** Apply a value to the selected editable cells, turning line breaks into spaces for single-line fields. */
  const changeValue = (useCase: UseCase, column: UseCaseColumn, value: CellValue, typing = false) => {
    const targets = changeTargets(useCase, column).flatMap(({ useCase: row, column: other }) => {
      const next = typeof value === 'string' && isSingleLine(other) ? oneLine(value) : value;
      // Preserve unfinished decimal edits such as "1." while the user is still typing.
      const changed =
        typing && other.kind === 'percentage'
          ? cellText(row, other, grid.childCounts.value) !== next
          : differs(row, other, next);
      return changed ? [{ row, other, next }] : [];
    });
    if (!targets.length) return;
    const titles = [...new Set(targets.map((target) => target.other.title))];
    const rowCount = new Set(targets.map((target) => target.row.uid)).size;
    const what = rowCount > 1 ? `${rowCount} use cases` : useCase.id;
    magma.recordStep(`${listed(titles)} of ${what}`, typing ? `${useCase.uid}:${column.field}` : null);
    magma.batchEdit(() => targets.forEach(({ row, other, next }) => saveValue(row, other, next)));
  };

  const onTextInput = (useCase: UseCase, column: UseCaseColumn, event: Event) => {
    changeValue(useCase, column, typedText(column, event), true);
  };

  const beforePercentageInput = (event: InputEvent) => {
    // A discarded keystroke must not replace selected text with an empty score.
    if (event.inputType === 'insertText' && event.data && !/[\d.,]/.test(event.data)) event.preventDefault();
  };

  // Keep the cursor in place when filtering or clamping the typed percentage.
  const onPercentageInput = (useCase: UseCase, column: UseCaseColumn, event: Event) => {
    const input = event.target as HTMLInputElement;
    const percentage = typedPercentage(input.value);
    if (percentage !== input.value) {
      const cursor = (input.selectionStart ?? input.value.length) - (input.value.length - percentage.length);
      input.value = percentage;
      input.setSelectionRange(Math.max(cursor, 0), Math.max(cursor, 0));
      if (percentage === cellText(useCase, column, grid.childCounts.value)) return;
    }
    changeValue(useCase, column, percentage, true);
  };

  return { changeValue, saveValue, differs, onTextInput, beforePercentageInput, onPercentageInput };
}
