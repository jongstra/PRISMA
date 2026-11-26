// Deleting use cases from a sheet (see UseCaseTable.vue): the × of a row deletes that row, the button under a selection
// deletes the selected rows, and the button in the header deletes all use cases of the sheet but IN and THR. Their child
// use cases are kept but lose their parent.

import Swal from 'sweetalert2';
import { nextTick, ref } from 'vue';
import { magmaStore, type UseCase } from '@/stores/magma';
import { tacticsStore } from '@/stores/tactics';
import type { SheetGrid } from './sheetGrid';
import { undoShortcut } from './undoKeys';
import type { SheetSelection } from './useCellSelection';
import type { SheetFocus } from './useSheetFocus';
import { notifySheetChange } from './useSheetChanges';

// A short list of use case IDs for a message, e.g. "DOS-1-A, DOS-1-B and 3 more".
const listIds = (useCases: UseCase[], max = 5) => {
  const ids = useCases
    .slice(0, max)
    .map((useCase) => useCase.id)
    .join(', ');
  return useCases.length > max ? `${ids} and ${useCases.length - max} more` : ids;
};

export function useSheetDelete(grid: SheetGrid, selection: SheetSelection, focus: SheetFocus) {
  const magma = magmaStore();
  const tactics = tacticsStore();

  // While the mouse is on a delete button, the rows it would delete are marked: the row of a ×, the selected rows for
  // the button under the selection, or all rows but IN and THR for the button in the header.
  const markedUids = ref<string[]>([]);
  const markForDelete = (useCases: UseCase[]) => {
    markedUids.value = useCases.map((useCase) => useCase.uid);
  };
  const markedForDelete = (useCase: UseCase) => markedUids.value.includes(useCase.uid);

  /**
   * Deletes the use cases, as one undo step, without asking: a short message says what was deleted, with a button to
   * undo it (as Ctrl+Z does), and names the child use cases that lost their parent, so they can get another one. The
   * cursor goes to the row that takes the place of the (first) deleted row.
   */
  const deleteUseCases = (deleted: UseCase[]) => {
    // The row that takes the place of the first deleted row: the one below it, or else the one above.
    const deletedUids = new Set(deleted.map((useCase) => useCase.uid));
    const order = grid.rows.value.map((useCase) => useCase.uid);
    const first = order.findIndex((uid) => deletedUids.has(uid));
    const remaining = (uids: string[]) => uids.find((uid) => !deletedUids.has(uid));
    const takesPlace = remaining(order.slice(first + 1)) ?? remaining(order.slice(0, first).reverse());
    const children = [...new Set(deleted.flatMap((target) => magma.getChildUseCases(target)))].filter(
      (child) => !deleted.includes(child),
    );
    magma.recordStep(deleted.length > 1 ? `Delete ${deleted.length} use cases` : `Delete ${deleted[0]!.id}`);
    magma.removeUseCasesByUid(deleted.map((target) => target.uid));
    selection.clear();
    markForDelete([]);
    if (takesPlace) {
      nextTick(() => focus.focusInRow(takesPlace));
    }
    const lost =
      children.length === 1
        ? `1 use case lost its parent: ${listIds(children)}.`
        : `${children.length} use cases lost their parent: ${listIds(children)}.`;
    const title =
      deleted.length > 1 ? `Deleted ${deleted.length} use cases: ${listIds(deleted)}.` : `Deleted ${deleted[0]!.id}.`;
    notifySheetChange(title, children.length > 0 ? lost : undefined);
  };

  /** Deletes all use cases of the sheet but IN and THR, after a question. */
  const confirmRemoveUseCaseLevel = () => {
    if (magma.activeTabUseCases(tactics.domain).length > 0) {
      // The use cases on the level below are kept, but lose their parent.
      const deleted = magma.activeTabUseCases(tactics.domain).filter((useCase) => !useCase.permanent);
      const orphans = new Set(deleted.flatMap((useCase) => magma.getChildUseCases(useCase)));
      const orphansWarning =
        orphans.size === 0 ? '' : `\n\n${orphans.size} use case(s) on the level below will lose their parent.`;
      Swal.fire({
        title: `You are about to delete all ${magma.activeTab} use cases`,
        text: `You can undo this (${undoShortcut()}).${orphansWarning}\n\nDo you wish to proceed?`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#d33',
        cancelButtonColor: 'green',
        confirmButtonText: `Yes, delete all ${magma.activeTab} use cases`,
        cancelButtonText: 'No, cancel',
        reverseButtons: true,
      }).then((result) => {
        markForDelete([]);
        if (result.isConfirmed) {
          magma.recordStep(`Delete all ${magma.activeTab} use cases`);
          magma.removeActiveTabUseCases(tactics.domain);
        }
      });
    }
  };

  return { markForDelete, markedForDelete, deleteUseCases, confirmRemoveUseCaseLevel };
}
