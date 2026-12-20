// Typing an ID in a sheet (see UseCaseTable.vue). An ID is renamed when its field is left, and its children move along
// to the new ID. While a base such as THR-1 is typed in a selected ID, the selected rows (but IN and THR) get lettered IDs
// when the cell is left: THR-1-E, THR-1-F … in the order of the sheet, after the letters already in use (see
// letteredIds.ts). The other selected IDs show what they will become. Esc puts the old IDs back.

import Swal from 'sweetalert2';
import { computed, ref, type Ref } from 'vue';
import { letteredIds } from '@/domain/magma/letteredIds';
import { magmaStore } from '@/stores/magma';
import type { UseCase } from '@/domain/magma/useCase';
import { tacticsStore } from '@/stores/tactics';
import type { SheetGrid } from './sheetGrid';
import { onTextKeydown, typedText } from './textFields';
import type { UseCaseColumn } from './useCaseColumns';
import type { SheetSelection } from './useCellSelection';

/** renamable: the selected use cases that a base typed in a selected ID gives lettered IDs (all but IN and THR). */
export function useIdEditing(grid: SheetGrid, selection: SheetSelection, renamable: Ref<UseCase[]>) {
  const magma = magmaStore();
  const tactics = tacticsStore();

  const idDraft = ref<{ uid: string; text: string } | null>(null);
  const clearIdDraft = () => {
    idDraft.value = null;
  };

  /** The lettered IDs a base typed in a selected ID gives the selected rows, by uid; empty when it gives none. */
  const idPreview = computed(() => {
    const draft = idDraft.value;
    const base = draft?.text.trim() ?? '';
    const idSelected = selection.columns.value.some((field) => grid.columnOf.value.get(field)?.kind === 'id');
    if (!draft || !idSelected || !selection.rows.value.includes(draft.uid) || /^$|[\s,]/.test(base)) {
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
  });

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
    idDraft.value = { uid: useCase.uid, text: typedText(column, event) };
  };

  /** Enter ends editing, as in a text of one line; Esc puts the old ID back (and the old IDs of a selection). */
  const onIdKeydown = (useCase: UseCase, column: UseCaseColumn, event: KeyboardEvent) => {
    onTextKeydown(column, event);
    if (event.key === 'Escape') {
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

  return { idPreview, previewId, shownId, clearIdDraft, onIdInput, onIdKeydown, renameUseCase };
}
