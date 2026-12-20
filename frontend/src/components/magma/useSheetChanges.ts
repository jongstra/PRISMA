// Changes in the cells of a sheet (see UseCaseTable.vue). Each change first records an undo step (see recordStep in the
// store), described by what it changes; the changes in one cell make one step until the cell is left. A change in a
// selected cell goes to all selected cells of the same kind that can be changed.

import { notifyUndoable } from '@/components/common/notify';
import { magmaStore } from '@/stores/magma';
import type { UseCase } from '@/domain/magma/useCase';
import { canChange, type CellValue } from './cellRules';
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

  /** A change in a cell: recorded as an undo step, then made in the cell and in the other cells it goes to. */
  const changeCells = (
    useCase: UseCase,
    column: UseCaseColumn,
    change: (target: UseCase, column: UseCaseColumn) => void,
  ) => {
    const targets = changeTargets(useCase, column);
    const titles = [...new Set(targets.map((target) => target.column.title))];
    const rowCount = new Set(targets.map((target) => target.useCase.uid)).size;
    const what = rowCount > 1 ? `${rowCount} use cases` : useCase.id;
    magma.recordStep(`${listed(titles)} of ${what}`, `${useCase.uid}:${column.field}`);
    magma.batchEdit(() => targets.forEach((target) => change(target.useCase, target.column)));
  };

  /** Saves a value in a cell, without an undo step of its own. */
  const saveValue = (target: UseCase, column: UseCaseColumn, value: CellValue) => {
    magma.updateUseCase(target.uid, { [column.field]: value });
  };

  /** A value chosen or pasted in a cell: a parent or technique from its search field, or the switch. */
  const changeValue = (useCase: UseCase, column: UseCaseColumn, value: CellValue) => {
    changeCells(useCase, column, (target, other) => saveValue(target, other, value));
  };

  /** A changed text, with its line breaks as spaces in a text of one line. */
  const onTextInput = (useCase: UseCase, column: UseCaseColumn, event: Event) => {
    const text = typedText(column, event);
    changeCells(useCase, column, (target, other) =>
      saveValue(target, other, isSingleLine(other) ? oneLine(text) : text),
    );
  };

  /**
   * A typed percentage: kept to digits with one decimal point and at most 100 (see percentageInput.ts), then saved. When
   * the text changes, the cursor stays where it was.
   */
  const onPercentageInput = (useCase: UseCase, column: UseCaseColumn, event: Event) => {
    const input = event.target as HTMLInputElement;
    const percentage = typedPercentage(input.value);
    if (percentage !== input.value) {
      const cursor = (input.selectionStart ?? input.value.length) - (input.value.length - percentage.length);
      input.value = percentage;
      input.setSelectionRange(Math.max(cursor, 0), Math.max(cursor, 0));
    }
    changeValue(useCase, column, percentage);
  };

  const fillSelection = (useCase: UseCase, column: UseCaseColumn, value: CellValue) => {
    for (const target of changeTargets(useCase, column)) saveValue(target.useCase, target.column, value);
  };
  return { changeValue, saveValue, fillSelection, onTextInput, onPercentageInput };
}
