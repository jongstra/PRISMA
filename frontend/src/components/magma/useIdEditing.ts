// Typing an ID in a sheet (see UseCaseTable.vue). An ID is renamed when its field is left, and its children move along
// to the new ID. While a base such as THR-1 is typed in a selected ID, the selected rows (but IN and THR) get lettered IDs
// when the cell is left: THR-1-E, THR-1-F … in the order of the sheet, after the letters already in use (see
// letteredIds.ts). The other selected IDs show what they will become. Esc puts the old IDs back.

import Swal from 'sweetalert2';
import { closeUndoableNotice } from '@/components/common/notify';
import { computed, shallowRef, watch, type Ref } from 'vue';
import { letteredIds } from '@/domain/magma/letteredIds';
import { magmaStore } from '@/stores/magma';
import type { UseCase } from '@/domain/magma/useCase';
import { tacticsStore } from '@/stores/tactics';
import type { SheetGrid } from './sheetGrid';
import { undoKey } from './undoKeys';
import { onTextKeydown, typedText } from './textFields';
import type { UseCaseColumn } from './useCaseColumns';
import type { SheetSelection } from './useCellSelection';

/** renamable: the selected use cases that a base typed in a selected ID gives lettered IDs (all but IN and THR). */
export function useIdEditing(grid: SheetGrid, selection: SheetSelection, renamable: Ref<UseCase[]>) {
  const magma = magmaStore();
  const tactics = tacticsStore();

  // A mousedown elsewhere clears the selection before the browser commits the ID. Keep the exact preview
  // with the typed value so clicking Save commits the same IDs as Enter.
  const idDraft = shallowRef<{ uid: string; text: string; preview: Map<string, string> } | null>(null);
  const idPreview = computed(() => idDraft.value?.preview ?? new Map<string, string>());
  const clearIdDraft = () => {
    idDraft.value = null;
  };

  /** The lettered IDs a base typed in a selected ID gives the selected rows, by uid; empty when it gives none. */
  const letteredPreview = (uid: string, base: string) => {
    const idSelected = selection.columns.value.some((field) => grid.columnOf.value.get(field)?.kind === 'id');
    if (!idSelected || !selection.rows.value.includes(uid) || /^$|[\s,]/.test(base)) {
      return new Map<string, string>();
    }
    const renamed = renamable.value;
    if (renamed.length < 2) {
      return new Map<string, string>();
    }
    const reserved = magma.reservedIds(tactics.domain);
    for (const row of renamed) reserved.delete(row.id);
    const ids = letteredIds(base, renamed.length, [...reserved]);
    return new Map(renamed.map((useCase, index) => [useCase.uid, ids[index]!]));
  };

  // Resizing changes the targets, even when the selection shrinks back to one cell. Clearing it or
  // starting a different selection on mousedown must retain the last preview until blur.
  watch(
    selection.range,
    (range, previous) => {
      const draft = idDraft.value;
      if (draft && range && (selection.active.value || range.anchor === previous?.anchor)) {
        // Shrinking a range after Enter can exclude the field being edited. Move the draft with
        // the cursor before its old field blurs, so no excluded row gets renamed.
        const { anchor } = range;
        const includesDraft = selection.active.value
          ? selection.columns.value.includes('id') && selection.rows.value.includes(draft.uid)
          : anchor.field === 'id' && anchor.uid === draft.uid;
        let uid = draft.uid;
        if (!includesDraft) {
          if (anchor.field !== 'id' || magma.getUseCaseByUid(anchor.uid)?.permanent) {
            clearIdDraft();
            return;
          }
          uid = anchor.uid;
        }
        idDraft.value = { uid, text: draft.text, preview: letteredPreview(uid, draft.text.trim()) };
      }
    },
    { flush: 'sync' },
  );

  /** The new ID a selected ID cell shows while a base is typed in another one, or null. */
  const previewId = (useCase: UseCase) =>
    useCase.uid !== idDraft.value?.uid ? (idPreview.value.get(useCase.uid) ?? null) : null;

  /**
   * The text an ID field shows: the ID as it is being typed (the sheet redraws while it is typed, and must not put the
   * old ID back), the ID a selection will get, or the ID.
   */
  const shownId = (useCase: UseCase) =>
    idDraft.value?.uid === useCase.uid ? idDraft.value.text : (previewId(useCase) ?? useCase.id);

  /** A typed ID is only renamed when the field is left (see renameUseCase). */
  const onIdInput = (useCase: UseCase, column: UseCaseColumn, event: Event) => {
    const text = typedText(column, event);
    closeUndoableNotice();
    idDraft.value = { uid: useCase.uid, text, preview: letteredPreview(useCase.uid, text.trim()) };
  };

  /** Return exactly the renames shown by the preview, including its active cell. */
  const pendingRename = (useCase: UseCase) => {
    const draft = idDraft.value;
    if (!draft || draft.uid !== useCase.uid) return [];
    if (draft.preview.has(useCase.uid)) return [...draft.preview].map(([uid, id]) => ({ uid, id }));
    return draft.text.trim() === useCase.id ? [] : [{ uid: useCase.uid, id: draft.text.trim() }];
  };

  const onIdKeydown = (useCase: UseCase, column: UseCaseColumn, event: KeyboardEvent) => {
    onTextKeydown(column, event);
    if (event.key === 'Escape') {
      (event.target as HTMLTextAreaElement).value = useCase.id;
      clearIdDraft();
    } else if (undoKey(event) === 'undo' && idDraft.value?.uid === useCase.uid) {
      // Put the pending rename on the sheet's Redo stack. It survives undoing the row itself.
      event.preventDefault();
      event.stopPropagation();
      const renames = pendingRename(useCase);
      clearIdDraft();
      if (renames.length) magma.renameUseCases(renames, 'undoDraft');
    }
  };

  /** Both change and blur can fire. Only the first consumes the draft. */
  const renameUseCase = (useCase: UseCase, event: Event) => {
    if (idDraft.value?.uid !== useCase.uid) return;
    const renames = pendingRename(useCase);
    clearIdDraft();
    if (!renames.length) return;
    const problem = magma.renameUseCases(renames, 'commitDraft');
    if (problem) {
      (event.target as HTMLTextAreaElement).value = useCase.id;
      Swal.fire({ icon: 'error', titleText: renames.length > 1 ? 'IDs not changed' : 'ID not changed', text: problem });
    }
  };

  const copiedId = (row: UseCase) => idPreview.value.get(row.uid) ?? shownId(row);
  return { copiedId, clearIdDraft, idPreview, previewId, shownId, onIdInput, onIdKeydown, renameUseCase };
}
