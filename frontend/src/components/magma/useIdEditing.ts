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
  let undone: {
    draft: NonNullable<typeof idDraft.value>;
    redoDepth: number;
    range: typeof selection.range.value;
  } | null = null;
  const clearIdDraft = () => {
    idDraft.value = null;
    undone = null;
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
        idDraft.value = { ...draft, preview: letteredPreview(draft.uid, draft.text.trim()) };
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
    undone = null;
    idDraft.value = { uid: useCase.uid, text, preview: letteredPreview(useCase.uid, text.trim()) };
  };

  /** Enter ends editing, as in a text of one line; Esc puts the old ID back (and the old IDs of a selection). */
  const onIdKeydown = (useCase: UseCase, column: UseCaseColumn, event: KeyboardEvent) => {
    onTextKeydown(column, event);
    // An uncommitted rename is one edit, even for a paste that bypasses the browser's typing history.
    const action = undoKey(event);
    if (action === 'undo' && idDraft.value?.uid === useCase.uid) {
      event.preventDefault();
      event.stopPropagation();
      undone = { draft: idDraft.value, redoDepth: magma.history.redo.length, range: selection.range.value };
      idDraft.value = null;
    } else if (
      action === 'redo' &&
      undone?.draft.uid === useCase.uid &&
      magma.history.redo.length === undone.redoDepth
    ) {
      event.preventDefault();
      event.stopPropagation();
      // Undo may have stepped past the draft into the sheet. Replay those older changes first.
      const { draft, range } = undone;
      if (range) selection.select(range.anchor, range.focus);
      else selection.clear();
      idDraft.value = draft;
      undone = null;
    } else if (event.key === 'Escape') {
      (event.target as HTMLTextAreaElement).value = useCase.id;
      clearIdDraft();
    }
  };

  /**
   * Renames a use case when its ID field is committed (Enter, or leaving the field), or the selected ones with lettered
   * IDs. A refused rename (empty, with a space, or an ID that already exists) is explained, and the field shows the
   * current ID again.
   */
  const renameUseCase = (useCase: UseCase, event: Event) => {
    // Programmatic clipboard insertions and a typed base equal to the old ID can blur without a change event.
    // The first event consumes the draft so a subsequent blur cannot rename the same selection twice.
    undone = null;
    if (idDraft.value?.uid !== useCase.uid) return;
    const field = event.target as HTMLTextAreaElement;
    const lettered = [...idPreview.value].map(([uid, id]) => ({ uid, id }));
    clearIdDraft();
    if (lettered.some((rename) => rename.uid === useCase.uid)) {
      magma.recordStep(`ID of ${lettered.length} use cases`);
      const problem = magma.renameUseCases(lettered); // the letters are free, so this is not refused
      if (problem) {
        field.value = useCase.id;
        Swal.fire({ icon: 'error', titleText: 'IDs not changed', text: problem });
      }
      return;
    }
    const problem = magma.renameProblem(useCase.uid, field.value);
    if (problem) {
      field.value = useCase.id;
      Swal.fire({ icon: 'error', titleText: 'ID not changed', text: problem });
    } else if (field.value.trim() !== useCase.id) {
      magma.recordStep(`ID of ${useCase.id}`);
      magma.renameUseCase(useCase.uid, field.value);
    }
  };

  const copiedId = (row: UseCase) => idPreview.value.get(row.uid) ?? shownId(row);
  return { copiedId, clearIdDraft, idPreview, previewId, shownId, onIdInput, onIdKeydown, renameUseCase };
}
