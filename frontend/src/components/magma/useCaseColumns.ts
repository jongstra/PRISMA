// The columns of the L1, L2 and L3 sheets on the MaGMa page, from left to right. The description is shown when the mouse
// is on the column header. Each column is at least as wide as its header needs on one line (12.5px bold), with room on
// the right of the centred title for the sort arrow: about 17px for its gap, the arrow and some space before the border.
// The titles have no % sign, so the columns can be narrower: the hint of a column with percentages says 'in %'.
//
// The kind of a column says how its cells behave: what they show, whether they can be changed, how they sort, copy,
// cut and paste (see cellRules.ts and pastedValues.ts). A column of a new kind is added here, not with an if on its
// field somewhere in the sheet.

import type { SheetLevel } from '@/stores/magmaTabs';

/** The calculated percentages of a use case: the averages of L1 and L2, and the weight and potential of every level. */
export type CalculatedField = 'visibility' | 'implementation' | 'effectiveness' | 'weight' | 'potential';

interface ColumnBase {
  title: string;
  description: string;
  width: number; // in pixels
}

export type UseCaseColumn = ColumnBase &
  (
    | { kind: 'id'; field: 'id' } // the ID: renamed when the cell is left, and lettered for a selection
    | { kind: 'text'; field: 'name' | 'description' | 'dataSource'; multiline?: true }
    | {
        kind: 'percentage'; // typed as text, see percentageInput.ts
        field: 'visibility' | 'implementation' | 'effectiveness' | 'inImpact' | 'thrImpact' | 'outImpact';
        impact?: true; // IN, THR or OUT impact: not applicable to IN and THR, and the three must add up to 100
        fromTechnique?: true; // the visibility of a rule: taken from its ATT&CK technique unless Override is on
      }
    | { kind: 'parent'; field: 'parentIds' }
    | { kind: 'technique'; field: 'attackTechniqueId' }
    | { kind: 'switch'; field: 'visibilityFromAttackTechniqueOverride' }
    | {
        kind: 'count'; // the number of child or grandchild use cases
        field: 'L1nrChildren' | 'L2nrChildren' | 'L1nrGrandChildren';
        of: 'children' | 'grandChildren';
      }
    | { kind: 'calculated'; field: CalculatedField }
    | { kind: 'risk'; field: 'risk' }
  );

/** Whether the cells of a column can be changed in the sheet (counts, calculated percentages and the risk cannot). */
export const isEditable = (column: UseCaseColumn) =>
  column.kind !== 'count' && column.kind !== 'calculated' && column.kind !== 'risk';

/** Whether a column holds text of several lines: the description. Its text is aligned left. */
export const isMultiline = (column: UseCaseColumn) => column.kind === 'text' && !!column.multiline;

/** Whether a column holds text of one line: Enter ends editing (as in a spreadsheet), and line breaks become spaces. */
export const isSingleLine = (column: UseCaseColumn) =>
  column.kind === 'id' || (column.kind === 'text' && !column.multiline);

const id: UseCaseColumn = {
  kind: 'id',
  field: 'id',
  title: 'ID',
  description: 'The ID of the use case, unique within the domain. When it changes, its child use cases move along.',
  width: 86,
};
const name: UseCaseColumn = {
  kind: 'text',
  field: 'name',
  title: 'Use Case Name',
  description: 'A short name.',
  width: 155,
};
const description: UseCaseColumn = {
  kind: 'text',
  field: 'description',
  title: 'Description',
  description: 'What the use case is about.',
  width: 258,
  multiline: true,
};

// The scores of L1 and L2: averages of the use cases one level down.
const averaged = (below: string): UseCaseColumn[] => [
  {
    kind: 'calculated',
    field: 'visibility',
    title: 'Visibility',
    description: `The average visibility of its ${below} use cases, in %.`,
    width: 90,
  },
  {
    kind: 'calculated',
    field: 'implementation',
    title: 'Implementation',
    description: `The average implementation of its ${below} use cases, in %.`,
    width: 132,
  },
  {
    kind: 'calculated',
    field: 'effectiveness',
    title: 'Effectiveness',
    description: `The average effectiveness of its ${below} use cases, in %.`,
    width: 120,
  },
  {
    kind: 'calculated',
    field: 'weight',
    title: 'Weight',
    description: `The average weight (overall score) of its ${below} use cases, in %.`,
    width: 80,
  },
  {
    kind: 'calculated',
    field: 'potential',
    title: 'Potential',
    description: 'How much the detection can still improve, in %: 100% minus the weight.',
    width: 90,
  },
];

const IMPACT = 'IN, THR and OUT impact together make 100%.';

// The parent column of L2 and L3. A long word such as 'Reconnaissance' fits on a line of the chosen parent.
const parent = (description: string): UseCaseColumn => ({
  kind: 'parent',
  field: 'parentIds',
  title: 'Parent Use Case',
  description,
  width: 143,
});

export const USE_CASE_COLUMNS: Record<SheetLevel, UseCaseColumn[]> = {
  L1: [
    id,
    name,
    description,
    {
      kind: 'count',
      field: 'L1nrChildren',
      of: 'children',
      title: 'L2 UCs',
      description: 'The number of L2 use cases with this use case as their parent.',
      width: 80,
    },
    {
      kind: 'count',
      field: 'L1nrGrandChildren',
      of: 'grandChildren',
      title: 'L3 UCs',
      description: 'The number of L3 use cases under its L2 use cases.',
      width: 80,
    },
    ...averaged('L2'),
    {
      kind: 'percentage',
      field: 'inImpact',
      impact: true,
      title: 'IN Impact',
      description: `For a business risk, in %: the part of an attack in the IN phase (getting in), detected by the cumulative IN use cases. ${IMPACT}`,
      width: 94,
    },
    {
      kind: 'percentage',
      field: 'thrImpact',
      impact: true,
      title: 'THR Impact',
      description: `For a business risk, in %: the part of an attack in the THROUGH phase (moving through the network), detected by the cumulative THR use cases. ${IMPACT}`,
      width: 107,
    },
    {
      kind: 'percentage',
      field: 'outImpact',
      impact: true,
      title: 'OUT Impact',
      description: `For a business risk, in %: the part of an attack in the OUT phase (reaching its goal), detected by the risk's own use cases. ${IMPACT}`,
      width: 108,
    },
    {
      kind: 'risk',
      field: 'risk',
      title: 'Risk',
      description:
        'The risk score, higher is worse: 100% minus (IN weight × IN impact + THR weight × THR impact + own weight × OUT impact).',
      width: 63,
    },
  ],
  L2: [
    id,
    name,
    description,
    parent('The L1 use case (a business risk, or IN or THR) that this use case belongs to.'),
    {
      kind: 'count',
      field: 'L2nrChildren',
      of: 'children',
      title: 'L3 UCs',
      description: 'The number of L3 use cases with this use case as their parent.',
      width: 80,
    },
    ...averaged('L3'),
  ],
  L3: [
    id,
    name,
    description,
    parent('The L2 use case that this detection rule belongs to.'),
    {
      kind: 'text',
      field: 'dataSource',
      title: 'Data Source',
      description:
        'Where the data of the rule comes from, such as a log source. The Insights tab shows scores per data source.',
      width: 120,
    },
    {
      kind: 'technique',
      field: 'attackTechniqueId',
      title: 'ATT&CK Technique',
      description:
        'The ATT&CK technique or sub-technique that the rule detects. Its visibility comes from the loaded DeTT&CT file, unless Override is on.',
      width: 154,
    },
    {
      kind: 'switch',
      field: 'visibilityFromAttackTechniqueOverride',
      title: 'Override',
      description: 'On: use your own visibility instead of the DeTT&CT visibility of the technique.',
      width: 89,
    },
    {
      kind: 'percentage',
      field: 'visibility',
      fromTechnique: true,
      title: 'Visibility',
      description:
        'How much of the data the rule needs is available, in %. Taken from DeTT&CT (yellow) when the rule has a technique and Override is off; otherwise your own value.',
      width: 90,
    },
    {
      kind: 'percentage',
      field: 'implementation',
      title: 'Implementation',
      description:
        'How free of false positives the rule is, in %: 100% minus the share of its alerts that are false positives. A rule without alerts in the period may count as 100%.',
      width: 132,
    },
    {
      kind: 'percentage',
      field: 'effectiveness',
      title: 'Effectiveness',
      description:
        'How well the rule is tested, so it does not miss attacks, in %: from 20% (untested) to 100% (tested regularly with attack simulation tools).',
      width: 120,
    },
    {
      kind: 'calculated',
      field: 'weight',
      title: 'Weight',
      description: 'Visibility × implementation × effectiveness, in %: the overall score of the rule.',
      width: 80,
    },
    {
      kind: 'calculated',
      field: 'potential',
      title: 'Potential',
      description: 'How much the rule can still improve, in %: 100% minus the weight.',
      width: 90,
    },
  ],
};
