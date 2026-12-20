// A value pasted into a cell of a sheet, read for its column: the value to save, or why it does not fit (it is then
// left out of the paste). An empty cell clears the value, as in a spreadsheet.

import { percentageProblem } from '@/domain/magma/validation';
import type { CellValue } from './cellRules';
import { oneLine } from './textFields';
import { isSingleLine, type UseCaseColumn } from './useCaseColumns';

export type PastedValue = { value: CellValue } | { problem: string };

const YES = ['yes', 'true', '1', 'on', 'ja'];
const NO = ['no', 'false', '0', 'off', 'nee', ''];

const firstWord = (text: string) => text.trim().split(/\s+/)[0] ?? '';

// The picker shows one parent. A copied cell must also retain any other imported links.
export function pastedParents(text: string): string[] {
  const ids = text.split(',').map((id) => id.trim());
  if (ids.length > 1 && ids.every((id) => !/\s/.test(id))) {
    const linked = [...new Set(ids.filter((id) => id && id !== 'none'))];
    return linked.length ? linked : ['none'];
  }
  return [firstWord(text) || 'none'];
}

/** The value of a pasted text for a column. techniqueIds are the ATT&CK techniques of the domain. */
export function readPastedValue(
  column: UseCaseColumn,
  text: string,
  techniqueIds: Set<string>,
  internal = false,
): PastedValue {
  const trimmed = text.trim();
  switch (column.kind) {
    case 'percentage': {
      // As typed, or as a spreadsheet shows it: 65, 65%, 72,5
      const percentage = trimmed.replace(/%$/, '').trim().replace(',', '.');
      if (trimmed === '') {
        return { value: '' };
      }
      return percentage && !percentageProblem(percentage)
        ? { value: percentage }
        : { problem: `"${trimmed}" is not a percentage from 0 to 100` };
    }
    case 'technique': {
      // The ID, also when the name follows it (T1071 Application Layer Protocol).
      const id = firstWord(trimmed).toUpperCase();
      if (id === '') {
        return { value: 'none' };
      }
      return techniqueIds.has(id) ? { value: id } : { problem: `"${id}" is not an ATT&CK technique` };
    }
    case 'parent': {
      return { value: pastedParents(trimmed) };
    }
    case 'switch': {
      const answer = trimmed.toLowerCase();
      if (YES.includes(answer) || NO.includes(answer)) {
        return { value: YES.includes(answer) };
      }
      return { problem: `"${trimmed}" is not yes or no` };
    }
    default:
      if (internal && column.kind === 'text') {
        return { value: isSingleLine(column) ? oneLine(text) : text };
      }
      return { value: isSingleLine(column) ? trimmed.replace(/\s*(\r\n|\r|\n)\s*/g, ' ') : trimmed };
  }
}
