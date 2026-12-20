// Copy, cut and paste in a sheet, to and from a spreadsheet (Excel, Google Sheets, Numbers): see UseCaseTable.vue and
// copiedCells.ts. Text that is selected in a field is copied, cut and pasted by the browser, as usual.

import Swal from 'sweetalert2';
import { computed, ref } from 'vue';
import { magmaStore } from '@/stores/magma';
import { levelOf } from '@/stores/magmaTabs';
import { hasTechnique, type UseCase } from '@/domain/magma/useCase';
import { tacticsStore } from '@/stores/tactics';
import { canChange, cellText, emptyValue } from './cellRules';
import { formatCopiedCells, parseCopiedCells } from './copiedCells';
import { pastedParents, readPastedValue } from './pastedValues';
import { cellAt, type SheetGrid } from './sheetGrid';
import { isMultiline, type UseCaseColumn } from './useCaseColumns';
import type { useIdEditing } from './useIdEditing';
import type { SheetSelection } from './useCellSelection';
import { notifySheetChange, type SheetChanges } from './useSheetChanges';

// PRISMA copies data rows only. Spreadsheets can use the same content as plain text.
const CELLS = 'application/x-prisma-cells';
const TSV = 'text/tab-separated-values';

export function useSheetClipboard(
  grid: SheetGrid,
  selection: SheetSelection,
  changes: SheetChanges,
  ids: ReturnType<typeof useIdEditing>,
) {
  const magma = magmaStore();
  const tactics = tacticsStore();
  const techniqueIds = computed(() => new Set(tactics.techniqueOptions.map((option) => option.id)));

  /** For a moment after a copy or cut of several cells, how many there were (the line under the selection says it). */
  const copiedNote = ref<string | null>(null);

  // Empties cut cells, as one undo step (see emptyValue): an ID, and the cells that cannot change, keep their value.
  const emptyCells = (useCases: UseCase[], cutColumns: UseCaseColumn[]) => {
    for (const useCase of useCases) {
      for (const column of cutColumns) {
        // Turning off a linked rule's override clears its manual visibility. Keep it when that score
        // is outside the cut, just as a cut keeps an ID that cannot be emptied.
        if (column.kind === 'switch' && hasTechnique(useCase) && !cutColumns.some((c) => c.field === 'visibility'))
          continue;
        const empty = emptyValue(column);
        if (empty !== null && canChange(useCase, column) && changes.differs(useCase, column, empty)) {
          changes.saveValue(useCase, column, empty);
        }
      }
    }
  };

  /**
   * Copying (⌘C or Ctrl+C): a selection of cells as a block that a spreadsheet can paste, or the cell with the cursor
   * when nothing is selected in it (a search field or switch has nothing to select). Cutting (⌘X, Ctrl+X) copies the same
   * and then empties those cells, as one undo step.
   */
  const onCopyOrCut = (event: ClipboardEvent) => {
    const at = cellAt(event);
    if (!at || !event.clipboardData) {
      return;
    }
    const field = at.target as HTMLInputElement | HTMLTextAreaElement;
    const text = at.target.matches('textarea, input[type="text"]');
    const textSelected = text && field.selectionStart !== field.selectionEnd;
    const allSelected = textSelected && field.selectionStart === 0 && field.selectionEnd === field.value.length;
    const block = selection.rows.value.length * selection.columns.value.length > 1;
    const column = grid.columnOf.value.get(at.cell.field);
    let rowUids: string[];
    let copiedColumns: UseCaseColumn[];
    if (block && (!textSelected || allSelected)) {
      rowUids = selection.rows.value;
      copiedColumns = grid.columns.value.filter((column) => selection.columns.value.includes(column.field));
    } else if (!textSelected && column) {
      rowUids = [at.cell.uid];
      copiedColumns = [column];
    } else {
      return;
    }
    event.preventDefault();
    const useCases = rowUids.map((uid) => magma.getUseCaseByUid(uid)!);
    const cells = useCases.map((useCase) =>
      copiedColumns.map((column) =>
        column.kind === 'id' ? ids.copiedId(useCase) : cellText(useCase, column, grid.childCounts.value),
      ),
    );
    const textBlock = formatCopiedCells(cells);
    event.clipboardData.setData(CELLS, textBlock);
    event.clipboardData.setData('text/plain', textBlock);
    const count = useCases.length * copiedColumns.length;
    const cut =
      event.type === 'cut' &&
      magma.clipboardEdit(
        count > 1 ? `Cut ${count} cells` : `Cut ${copiedColumns[0]!.title} of ${useCases[0]!.id}`,
        () => emptyCells(useCases, copiedColumns),
      );
    if (block) {
      copiedNote.value = `${count} cells ${cut ? 'cut' : 'copied'}`;
      setTimeout(() => (copiedNote.value = null), 2000);
    }
  };

  // A percentage, search field or switch replaces a whole value, including in the selected cells.
  const pasteOne = (useCase: UseCase, column: UseCaseColumn, text: string) => {
    const read = readPastedValue(column, text, techniqueIds.value);
    if ('problem' in read) {
      Swal.fire({ icon: 'error', titleText: 'Nothing pasted', text: `${read.problem}.` });
    } else {
      changes.changeValue(useCase, column, read.value);
    }
  };

  // Several cells paste right and down from the top left of a selection or the cursor, as one undo
  // step. Rows below the last get new use cases. Calculated and locked cells are skipped, and a first row with the column
  // titles is left out. A value that does not fit its column (see pastedValues.ts) is left out, and the message lists
  // it. The pasted cells are selected.
  const pasteBlock = (start: UseCase, startColumn: UseCaseColumn, cells: string[][], internal: boolean) => {
    const sheetColumns = grid.columns.value.slice(grid.columns.value.indexOf(startColumn));
    // Older PRISMA spreadsheets included % on scores and called the child counts “L2/L3 UC Related”.
    const isTitleRow = (row: string[]) =>
      row.every((text, index) => {
        const column = sheetColumns[index];
        if (!column) return false;
        let title = text.trim().toLowerCase();
        if (column.kind === 'percentage' || column.kind === 'calculated') title = title.replace(/\s*%$/, '');
        if (column.kind === 'count') title = title.replace(/ uc related$/, ' ucs');
        return title === column.title.toLowerCase();
      });
    const body = !internal && cells.length > 1 && isTitleRow(cells[0]!) ? cells.slice(1) : cells;
    const pastedColumns = sheetColumns.slice(0, Math.max(...body.map((row) => row.length)));
    const tab = grid.sheet.value;
    const rowsText = `${body.length} row${body.length > 1 ? 's' : ''}`;

    const rows = grid.rows.value;
    const startRow = rows.findIndex((useCase) => useCase.uid === start.uid);
    const uids = rows.slice(startRow, startRow + body.length).map((useCase) => useCase.uid);
    const existing = uids.length;
    const incomingIds = new Set(startColumn.kind === 'id' ? body.map((row) => row[0]!.trim()) : []);
    // A temporary ID must not take an unresolved link and then rewrite it when the row is renamed.
    const parentIndex = pastedColumns.findIndex((column) => column.kind === 'parent');
    if (parentIndex >= 0 && existing < body.length) {
      for (const row of body) {
        for (const id of pastedParents(row[parentIndex] ?? '')) incomingIds.add(id);
      }
    }
    const problems: string[] = [];
    let beyondLastColumn = 0;
    const changed = magma.clipboardEdit(`Paste ${rowsText} into ${tab}`, () => {
      while (uids.length < body.length) {
        magma.addNewUseCase(levelOf(tab), tactics.domain, incomingIds);
        uids.push(magma.useCases.at(-1)!.uid);
      }

      const populated = new Set<string>();
      const renames: { uid: string; id: string }[] = [];
      body.forEach((row, rowIndex) => {
        const useCase = magma.getUseCaseByUid(uids[rowIndex]!)!;
        // Apply a row together. Technique and Override jointly determine whether Visibility is locked.
        const updates = {};
        row.forEach((text, columnIndex) => {
          const column = pastedColumns[columnIndex];
          if (!column) {
            beyondLastColumn += text.trim() === '' ? 0 : 1;
          } else if (!canChange({ ...useCase, ...updates }, column)) {
            // calculated or locked: skipped
          } else if (column.kind === 'id') {
            if (text.trim() === useCase.id) populated.add(useCase.uid);
            else renames.push({ uid: useCase.uid, id: text.trim() });
          } else {
            const read = readPastedValue(column, text, techniqueIds.value, internal);
            if ('problem' in read) {
              problems.push(`${read.problem} (${useCase.id}, ${column.title})`);
            } else {
              if (text !== '') populated.add(useCase.uid);
              if (changes.differs(useCase, column, read.value)) {
                Object.assign(updates, { [column.field]: read.value });
              }
            }
          }
        });
        if (Object.keys(updates).length) magma.updateUseCase(useCase.uid, updates);
      });

      // The IDs are renamed together, so they may also swap; an ID that cannot be used is left out.
      const renamedUids = renames.map((rename) => rename.uid);
      const usable = renames.filter((rename, index) => {
        const problem =
          renames.findIndex((other) => other.id === rename.id) < index
            ? `"${rename.id}" is pasted twice`
            : magma.renameProblem(rename.uid, rename.id, renamedUids);
        if (problem) {
          problems.push(
            `${problem.replace(/\.? Choose another ID\.$|\.$/, '')} (${magma.getUseCaseByUid(rename.uid)!.id}, ID)`,
          );
        }
        return !problem;
      });
      const renameProblem = usable.length > 0 ? magma.renameUseCases(usable) : null;
      if (renameProblem) {
        problems.push(`${renameProblem.replace(/\.$/, '')} (IDs not changed)`);
      } else {
        for (const rename of usable) populated.add(rename.uid);
      }
      // A row containing only rejected data must not create an empty rule.
      const empty = new Set(uids.slice(existing).filter((uid) => !populated.has(uid)));
      if (empty.size) {
        magma.useCases = magma.useCases.filter((row) => !empty.has(row.uid));
        uids.splice(existing, uids.length - existing, ...uids.slice(existing).filter((uid) => !empty.has(uid)));
      }
    });
    const added = uids.length - existing;
    if (beyondLastColumn > 0) {
      problems.push(`${beyondLastColumn} beyond the last column`);
    }

    const more = problems.length > 3 ? `; and ${problems.length - 3} more` : '';
    const leftOut = `${problems.length} value${problems.length > 1 ? 's' : ''} left out: ${problems.slice(0, 3).join('; ')}${more}.`;
    if (startColumn.kind === 'id' && (changed || !problems.length)) ids.clearIdDraft();
    if (!changed) {
      if (problems.length) Swal.fire({ icon: 'error', titleText: 'Nothing pasted', text: leftOut });
      return;
    }
    selection.select(
      { uid: uids[0]!, field: startColumn.field },
      { uid: uids.at(-1)!, field: pastedColumns.at(-1)!.field },
    );
    const title = `Pasted ${rowsText} into ${tab}${added > 0 ? `, ${added} of them new` : ''}.`;
    notifySheetChange(title, problems.length > 0 ? leftOut : undefined);
  };

  const onPaste = (event: ClipboardEvent) => {
    const at = cellAt(event);
    const clipboard = event.clipboardData;
    if (!at || !clipboard) return;
    const useCase = magma.getUseCaseByUid(at.cell.uid);
    const column = grid.columnOf.value.get(at.cell.field);
    if (!useCase || !column) return;

    const format = clipboard.types?.includes(CELLS) ? CELLS : clipboard.types?.includes(TSV) ? TSV : 'text/plain';
    const table = format !== 'text/plain' || /<table[\s>]/i.test(clipboard.getData('text/html'));
    // Tabs and line breaks in prose belong to the description, even when pasted at the caret.
    if (isMultiline(column) && !table) return;
    const field = at.target;
    const text = clipboard.getData(format);
    const cells = parseCopiedCells(text);
    if (!cells.length) return;
    const oneValue = cells.length === 1 && cells[0]!.length === 1;
    if (oneValue && field instanceof HTMLTextAreaElement) {
      // Preserve the caret and selected text. Only decode spreadsheet quoting and row separators here.
      const value = cells[0]![0]!;
      if (format === 'text/plain' && (value === text || (!table && !/[\r\n\t]/.test(text)))) return;
      event.preventDefault();
      field.setRangeText(value, field.selectionStart!, field.selectionEnd!, 'end');
      field.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    event.preventDefault();
    if (oneValue) {
      pasteOne(useCase, column, cells[0]![0]!);
    } else {
      const origin = selection.rows.value[0];
      const firstField = selection.columns.value[0];
      pasteBlock(
        origin ? magma.getUseCaseByUid(origin)! : useCase,
        firstField ? grid.columnOf.value.get(firstField)! : column,
        cells,
        format === CELLS,
      );
    }
  };

  return { copiedNote, onCopyOrCut, onPaste };
}
