// The tabs of the MaGMa page and the sorting of its sheets: the shape of that state in the MaGMa store (magma.ts).

/** The tabs of the MaGMa page: the sheets of the use cases on each level, then the heatmap, insights and summary. */
export type SheetLevel = 'L1' | 'L2' | 'L3';
export type MagmaTab = SheetLevel | 'Heatmap' | 'Insights' | 'Summary';
export const isSheet = (tab: MagmaTab): tab is SheetLevel => tab === 'L1' || tab === 'L2' || tab === 'L3';
/** The level of the use cases on a sheet. */
export const levelOf = (sheet: SheetLevel) => ({ L1: 1, L2: 2, L3: 3 })[sheet];

/** The column a sheet is sorted by, and in which direction (see components/magma/useCaseSort.ts). */
export type SortDirection = 'ascending' | 'descending';
export interface SheetSort {
  field: string;
  direction: SortDirection;
}
