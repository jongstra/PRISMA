<script setup lang="ts">
// The L1, L2 or L3 sheet of the MaGMa page (the active tab): one row per use case of the current domain, with a button
// to add a use case. The columns and how their cells behave are in useCaseColumns.ts and cellRules.ts; the cursor, the
// keys, changes, IDs, copy and paste, and deleting are in the use… composables and sheetKeys.ts next to this file.
import { computed, nextTick, ref, shallowRef, toRef, watch } from 'vue';
import { magmaStore } from '@/stores/magma';
import { levelOf, type SheetLevel } from '@/stores/magmaTabs';
import type { UseCase } from '@/domain/magma/useCase';
import { tacticsStore } from '@/stores/tactics';
import { childCounts as countChildren } from '@/domain/magma/hierarchy';
import { vHint } from '@/components/common/hint';
import { NOT_DETECTABLE_STYLE } from '@/components/common/notDetectableStyle';
import ScrollThumbs from '@/components/common/ScrollThumbs.vue';
import { useScrollArea } from '@/components/common/useScrollArea';
import OptionPicker from './OptionPicker.vue';
import { searchTechniques } from './optionSearch';
import { USE_CASE_COLUMNS, isMultiline, type CalculatedField, type UseCaseColumn } from './useCaseColumns';
import { cellState, cellText, countIds, indexIds, isLocked, sortValue } from './cellRules';
import { nextSort, sortedRows } from './useCaseSort';
import { frozenLefts, frozenWidth } from './frozenColumns';
import type { Cell } from './cellSelection';
import type { SheetGrid } from './sheetGrid';
import { useCellSelection } from './useCellSelection';
import { useSheetFocus } from './useSheetFocus';
import { sheetKeydown } from './sheetKeys';
import { useSheetChanges } from './useSheetChanges';
import { onTextKeydown } from './textFields';
import { useIdEditing } from './useIdEditing';
import { useSheetClipboard } from './useSheetClipboard';
import { useSheetDelete } from './useSheetDelete';

const props = defineProps<{ sheet: SheetLevel }>();

const magma = magmaStore();
const tactics = tacticsStore();

const sheet = toRef(props, 'sheet');
const level = computed(() => levelOf(props.sheet));
const columns = computed(() => USE_CASE_COLUMNS[props.sheet]);
const columnOf = computed(() => new Map<string, UseCaseColumn>(columns.value.map((column) => [column.field, column])));
const domainUseCases = computed(() => magma.useCases.filter((useCase) => useCase.domain === tactics.domain));
// The child and grandchild counts of the use cases of the domain, for the count columns of L1 and L2, and their IDs, for
// a duplicate ID and a parent that does not exist on the level above (see cellState).
const childCounts = computed(() => countChildren(domainUseCases.value));
const idIndex = computed(() => indexIds(domainUseCases.value));

// Each sheet is as wide as its columns (the delete column, the columns of useCaseColumns.ts, and the 2px between the cells
// and at both ends), so the columns the sheets share are equally wide on each sheet, whatever the width of the window.
const DELETE_COLUMN_WIDTH = 28;
const sheetWidth = computed(
  () =>
    DELETE_COLUMN_WIDTH + columns.value.reduce((sum, column) => sum + column.width, 0) + (columns.value.length + 2) * 2,
);
const useCases = computed(() => magma.useCasesOnLevel(level.value, tactics.domain));

// Keep the displayed order throughout an edit or selection. Sorting on a recalculated value such as Weight
// can otherwise move unrelated rows between the selection endpoints while the user is still typing.
const sort = computed(() => magma.sheetSorts[props.sheet] ?? null);
const sortColumn = computed(() => (sort.value && columnOf.value.get(sort.value.field)) || null);
const toggleSort = (field: string) => {
  magma.sheetSorts[props.sheet] = nextSort(sort.value, field);
};
const ariaSort = (field: string) => (sort.value?.field === field ? sort.value.direction : 'none');

const editing = ref(false);
const heldOrder = shallowRef<Map<string, number>>();
const stopEditing = (event: FocusEvent) => {
  magma.endStepGroup(); // Leaving a field ends its typing step, even within the same row.
  const row = event.currentTarget as HTMLElement;
  if (!(event.relatedTarget instanceof Node && row.contains(event.relatedTarget))) {
    editing.value = false;
  }
};

const rows = computed(() => {
  const column = sortColumn.value;
  if (!column) {
    return useCases.value;
  }
  const order = heldOrder.value;
  if (order) {
    // Look up live rows by UID so Undo and Redo work. New rows from a paste follow the original rows.
    const rank = (row: UseCase) => order.get(row.uid) ?? order.size;
    return useCases.value.slice().sort((a, b) => rank(a) - rank(b));
  }
  return sortedRows(
    useCases.value,
    sort.value,
    (useCase) => sortValue(useCase, column, childCounts.value),
    (useCase) => !!useCase.permanent,
  );
});

const grid: SheetGrid = { sheet, rows, columns, columnOf, childCounts };

// In a big enough window the sheet fills the window below the tabs and scrolls itself, with its column headers frozen
// at its top (useScrollArea.ts).
const sheetScroll = ref<HTMLElement | null>(null);
const sheetTable = ref<HTMLElement | null>(null);
const sheetArea = useScrollArea(sheetScroll, sheetTable);
const focus = useSheetFocus(sheetScroll, grid);

// Selecting cells with the mouse (see useCellSelection.ts). A change in a selected cell goes to all selected cells of
// the same kind; a base typed in a selected ID gives the selected rows lettered IDs (see useIdEditing.ts). Switching the
// sheet, the domain or the sort ends the selection.
const selection = useCellSelection(
  computed(() => rows.value.map((useCase) => useCase.uid)),
  computed(() => columns.value.map((column) => column.field)),
  focus.focusCell,
);
const { bottomLeft, dragging, cellClasses, onCellMousedown, onCellMouseenter } = selection;
watch([sheet, () => tactics.domain, sort], () => {
  editing.value = false;
  selection.clear();
  heldOrder.value = undefined;
});
watch(
  [editing, selection.active],
  ([focused, selected]) => {
    if (!focused && !selected) heldOrder.value = undefined;
    else if (sort.value && !heldOrder.value) {
      heldOrder.value = new Map(rows.value.map((row, index) => [row.uid, index]));
    }
  },
  { flush: 'sync' },
);
const cellFocused = (cell: Cell) => {
  focus.rememberField(cell);
  selection.onCellFocusin(cell);
};

// The use cases of the selected rows but IN and THR: the button under the selection deletes them, and a base typed in a
// selected ID gives them lettered IDs.
const deletableSelected = computed(() =>
  selection.rows.value
    .map((uid) => magma.getUseCaseByUid(uid))
    .filter((useCase): useCase is UseCase => !!useCase && !useCase.permanent),
);

const onSheetKeydown = sheetKeydown(grid, selection, focus);
const changes = useSheetChanges(grid, selection);
const { changeValue, onTextInput, beforePercentageInput, onPercentageInput } = changes;
const ids = useIdEditing(grid, selection, deletableSelected);
const { clearIdDraft, idPreview, previewId, shownId, onIdInput, onIdKeydown, renameUseCase } = ids;
const { copiedNote, onCopyOrCut, onPaste } = useSheetClipboard(grid, selection, changes, ids);
const { markForDelete, markedForDelete, deleteUseCases, confirmRemoveUseCaseLevel } = useSheetDelete(
  grid,
  selection,
  focus,
);
const deleteSelected = () => {
  // The selection button keeps focus in the cell. Discard its draft before removing the rows triggers blur.
  clearIdDraft();
  deleteUseCases(deletableSelected.value);
};

// A short line under the selection: a change goes to all of it. It has the button that deletes the selected rows. For a
// moment after a copy, it says how many cells were copied.
const selectionLabel = computed(() => {
  const count = selection.rows.value.length * selection.columns.value.length;
  if (copiedNote.value && count > 1) {
    return copiedNote.value;
  }
  const newIds = [...idPreview.value.values()];
  if (newIds.length > 1) {
    return `${newIds.length} IDs selected · Enter names them ${newIds[0]} to ${newIds.at(-1)}`;
  }
  return count > 1 ? `${count} cells selected · a change goes to all` : null;
});

// The delete column, ID and Use Case Name stay at the left while the sheet scrolls sideways (frozenColumns.ts). A cell
// that gets the cursor is scrolled into view beside them: past them and the 0.5rem of the sheet at its left
// (--frozen-span, see the styles).
const FROZEN = 2; // the columns after the delete column that stay: ID and Use Case Name
const frozenColumnWidths = computed(() => columns.value.slice(0, FROZEN).map((column) => column.width));
const lefts = computed(() => frozenLefts(DELETE_COLUMN_WIDTH, frozenColumnWidths.value));
const frozenSpan = computed(() => frozenWidth(DELETE_COLUMN_WIDTH, frozenColumnWidths.value));
const frozenClass = (index: number) => (index < FROZEN ? ['frozen', { 'frozen-last': index === FROZEN - 1 }] : []);
const frozenLeft = (index: number) => (index < FROZEN ? { left: `${lefts.value[index + 1]}px` } : {});

// When a selection made by dragging reaches into the columns hidden behind the frozen ones, they open up once it is
// made: its first column that can scroll comes into view beside the frozen columns, smoothly. (Doing it while dragging
// would move the cells under the mouse.)
watch(dragging, (now, before) => {
  if (!before || now) {
    return;
  }
  const fields: string[] = columns.value.map((column) => column.field);
  const field = selection.columns.value.find((candidate) => fields.indexOf(candidate) >= FROZEN);
  const uid = selection.rows.value[0];
  if (field && uid) {
    focus.scrollToCell({ uid, field }, 'smooth');
  }
});
const labelPosition = ref<{ top: string; left: string } | null>(null);
// Under the bottom left cell of the selection. It is placed again when the sheet scrolls: a frozen cell moves along with
// it, as when the hidden columns open up after a selection.
function placeLabel() {
  const scroll = sheetScroll.value;
  const cell = bottomLeft.value && focus.cellElement(bottomLeft.value);
  if (!scroll || !cell) {
    labelPosition.value = null;
    return;
  }
  const area = scroll.getBoundingClientRect();
  const box = cell.getBoundingClientRect();
  labelPosition.value = {
    top: `${box.bottom - area.top + scroll.scrollTop + 3}px`,
    left: `${box.left - area.left + scroll.scrollLeft}px`,
  };
}
watch(bottomLeft, async () => {
  await nextTick();
  placeLabel();
});

// The row below the L1 sheet: the average of each calculated column, with its label in the description (the column of
// several lines), and nothing below the other columns.
const average = (field: CalculatedField) => {
  const data = useCases.value;
  return data.length === 0
    ? ''
    : (data.reduce((sum, useCase) => sum + (Number(useCase[field]) || 0), 0) / data.length).toFixed(2);
};
const averageText = (column: UseCaseColumn) =>
  isMultiline(column) ? 'Averages →' : column.kind === 'calculated' ? average(column.field) : null;

// Adds empty use cases at the bottom of the sheet: one, or 5 or 10 at once (as one undo step).
const addUseCases = (count: number) => {
  magma.recordStep(count > 1 ? `Add ${count} use cases to ${props.sheet}` : `Add a use case to ${props.sheet}`);
  magma.batchEdit(() => {
    for (let added = 0; added < count; added++) {
      magma.addNewUseCase(level.value, tactics.domain);
    }
  });
};
const ADD_MORE = [5, 10];

// The use cases one level up that can be chosen as parent, sorted by ID. IDs that occur more than once are left out.
const parentLevelUseCases = computed(() => {
  const useCases = magma.useCasesOnLevel(level.value - 1, tactics.domain);
  const counts = countIds(useCases);
  return useCases.filter((useCase) => counts.get(useCase.id) === 1).sort((a, b) => a.id.localeCompare(b.id));
});
</script>

<template>
  <!-- The sheet scrolls sideways; the add button below it (in the caption, above the scroll bar) stays across the page
       with its text in view. -->
  <div
    ref="sheetScroll"
    class="sheet-scroll scroll-area"
    :class="{ scrolled: sheetArea.scrolled, 'scrolled-sideways': sheetArea.scrolledSideways }"
    @scroll.passive="bottomLeft && placeLabel()"
  >
    <!-- A press on it leaves the cursor in the active cell. -->
    <div v-if="selectionLabel && labelPosition" class="selection-label" :style="labelPosition" @mousedown.prevent>
      {{ selectionLabel }}
      <button
        v-if="deletableSelected.length > 0"
        type="button"
        class="delete-selected"
        tabindex="-1"
        @click="deleteSelected"
        @mouseenter="markForDelete(deletableSelected)"
        @mouseleave="markForDelete([])"
      >
        Delete {{ deletableSelected.length }} use case{{ deletableSelected.length > 1 ? 's' : '' }}
      </button>
    </div>
    <!-- The table and, behind its frozen columns, a white backdrop as high as the table (see the styles). -->
    <div class="sheet-grid" :style="{ '--frozen-span': `${frozenSpan + 8}px` }">
      <div class="frozen-backdrop" aria-hidden="true"></div>
      <table
        ref="sheetTable"
        border="1"
        class="fixed-table"
        :class="{ selecting: dragging }"
        :style="{ width: `${sheetWidth}px`, '--pattern-not-applicable': NOT_DETECTABLE_STYLE.backgroundImage }"
        @paste="onPaste"
        @copy="onCopyOrCut"
        @cut="onCopyOrCut"
        @keydown="onSheetKeydown"
      >
        <caption class="add-row">
          <div class="add-buttons">
            <button type="button" class="add-button" @click="addUseCases(1)">+ Add use case</button>
            <button
              v-for="count in ADD_MORE"
              :key="count"
              type="button"
              class="add-button add-more"
              :aria-label="`Add ${count} empty use cases`"
              v-hint="`Add ${count} empty use cases`"
              @click="addUseCases(count)"
            >
              +{{ count }}
            </button>
          </div>
        </caption>
        <thead>
          <tr>
            <!-- Deletes all use cases of this level. -->
            <th
              class="remove-col frozen frozen-start"
              :style="{ left: `${lefts[0]}px` }"
              v-hint="`Delete all ${sheet} use cases`"
              @click="confirmRemoveUseCaseLevel()"
              @mouseenter="markForDelete(rows.filter((useCase) => !useCase.permanent))"
              @mouseleave="markForDelete([])"
            >
              <!-- The button lets Tab and Enter reach it; its click goes on to the header cell (header-button). -->
              <button type="button" class="header-button" aria-label="Delete all use cases of this sheet">
                &#10806;
              </button>
            </th>
            <th
              v-for="(column, index) in columns"
              :key="column.field"
              v-hint="`${column.description}\n\nClick to sort.`"
              class="explained sortable"
              :class="[{ sorted: sort?.field === column.field }, frozenClass(index)]"
              :aria-sort="ariaSort(column.field)"
              :style="{ width: `${column.width}px`, ...frozenLeft(index) }"
              @click="toggleSort(column.field)"
            >
              <button type="button" class="header-button">
                {{ column.title
                }}<span v-if="sort?.field === column.field" class="sort-arrow" aria-hidden="true">
                  {{ sort.direction === 'ascending' ? '▲' : '▼' }}</span
                >
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          <!-- Rows for all use cases. -->
          <tr
            v-for="useCase in rows"
            :key="useCase.uid"
            :class="{ 'delete-marked': markedForDelete(useCase) }"
            @focusin="editing = true"
            @focusout="stopEditing"
          >
            <!-- Remove-use-case buttons; IN and THR cannot be deleted. -->
            <td
              class="remove-col frozen"
              :class="{ 'not-deletable': useCase.permanent }"
              :style="{ left: `${lefts[0]}px` }"
            >
              <button
                v-if="!useCase.permanent"
                class="remove-button"
                tabindex="-1"
                v-hint="'Delete this use case'"
                @click="deleteUseCases([useCase])"
                @mouseenter="markForDelete([useCase])"
                @mouseleave="markForDelete([])"
              >
                &times;
              </button>
            </td>

            <td
              v-for="(column, index) in columns"
              :key="column.field"
              :data-cell="`${useCase.uid}:${column.field}`"
              :class="[
                cellClasses({ uid: useCase.uid, field: column.field }),
                cellState(useCase, column, idIndex),
                frozenClass(index),
              ]"
              :style="frozenLeft(index)"
              @click.capture="selection.onCellClick"
              @mousedown="(event) => onCellMousedown({ uid: useCase.uid, field: column.field }, event)"
              @mouseenter="(event) => onCellMouseenter({ uid: useCase.uid, field: column.field }, event)"
              @focusin="cellFocused({ uid: useCase.uid, field: column.field })"
            >
              <input
                v-if="column.kind === 'percentage'"
                type="text"
                inputmode="decimal"
                :value="cellText(useCase, column, childCounts)"
                @beforeinput="beforePercentageInput"
                @input="(event) => onPercentageInput(useCase, column, event)"
                :disabled="isLocked(useCase, column)"
              />

              <div
                v-else-if="column.kind === 'id' || column.kind === 'text'"
                class="text-field"
                :class="{ 'left-aligned': isMultiline(column) }"
                @click="($event.currentTarget as HTMLElement).querySelector('textarea')?.focus()"
              >
                <!-- data-saved: the ID as it is saved, see undoKeys.ts. -->
                <textarea
                  v-if="column.kind === 'id'"
                  :value="shownId(useCase)"
                  :class="{ 'id-preview': previewId(useCase) !== null }"
                  @keydown="(event) => onIdKeydown(useCase, column, event)"
                  @blur="(event) => renameUseCase(useCase, event)"
                  @input="(event) => onIdInput(useCase, column, event)"
                  @change="(event) => renameUseCase(useCase, event)"
                  data-field="id"
                  :data-saved="useCase.id"
                  :data-bulk-rename="idPreview.has(useCase.uid) || undefined"
                  :disabled="isLocked(useCase, column)"
                ></textarea>
                <textarea
                  v-else
                  :value="cellText(useCase, column, childCounts)"
                  @keydown="(event) => onTextKeydown(column, event)"
                  @input="(event) => onTextInput(useCase, column, event)"
                  :data-field="column.field"
                  :disabled="isLocked(useCase, column)"
                ></textarea>
              </div>

              <OptionPicker
                v-else-if="column.kind === 'parent'"
                :model-value="useCase.parentIds?.[0]"
                :options="parentLevelUseCases"
                noun="use case"
                clear-hint="Clear the parent use case"
                @update:model-value="(id) => changeValue(useCase, column, [id])"
              />

              <OptionPicker
                v-else-if="column.kind === 'technique'"
                :model-value="useCase.attackTechniqueId"
                :options="tactics.techniqueOptions"
                :search="searchTechniques"
                noun="technique"
                @update:model-value="(id) => changeValue(useCase, column, id)"
              />

              <label v-else-if="column.kind === 'switch'" class="override-toggle" v-hint="column.description">
                <input
                  type="checkbox"
                  :checked="useCase.visibilityFromAttackTechniqueOverride"
                  @change="(event) => changeValue(useCase, column, (event.target as HTMLInputElement).checked)"
                />
                <span class="switch" aria-hidden="true"></span>
              </label>

              <!-- Calculated fields -->
              <input v-else-if="column.kind === 'risk'" :value="cellText(useCase, column, childCounts)" disabled />

              <div v-else class="uneditable">{{ cellText(useCase, column, childCounts) }}</div>
            </td>
          </tr>

          <!-- The empty rows add a little space (the table's border spacing) above and below the averages. -->
          <tr></tr>
          <tr v-if="sheet === 'L1'" class="averages">
            <td></td>
            <td v-for="column in columns" :key="column.field" :class="{ average: averageText(column) !== null }">
              {{ averageText(column) }}
            </td>
          </tr>
          <tr></tr>
        </tbody>
      </table>
    </div>
    <ScrollThumbs :area="sheetArea" />
  </div>
</template>

<style scoped src="./UseCaseTable.css"></style>
