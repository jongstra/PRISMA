// Typing in the text fields of a sheet (an ID, a name, a description, a data source): see UseCaseTable.vue.

import { isSingleLine, type UseCaseColumn } from './useCaseColumns';

export const oneLine = (text: string) => text.replace(/\r?\n|\r/g, ' ');

/** The typed text of a field: line breaks become spaces in a text of one line (and in an ID). */
export function typedText(column: UseCaseColumn, event: Event) {
  const textarea = event.target as HTMLTextAreaElement;
  if (isSingleLine(column) && /[\r\n]/.test(textarea.value)) {
    textarea.value = oneLine(textarea.value);
  }
  return textarea.value;
}

/**
 * Enter in a text of one line (and in an ID) ends editing, instead of adding a line; in a selection, the cell keeps the
 * cursor. The description can have several lines.
 */
export function onTextKeydown(column: UseCaseColumn, event: KeyboardEvent) {
  if (event.key === 'Enter' && isSingleLine(column) && !event.isComposing) {
    event.preventDefault(); // no new line: the sheet moves down (see sheetKeys.ts)
  }
}
