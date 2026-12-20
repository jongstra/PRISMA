// Validate a whole file before the user decides whether to replace the current sheets.
import { v4 as uuidv4 } from 'uuid';
import type { UseCase, UseCaseFromFile } from './useCase';
import {
  fillInDefaults,
  findMultipleParents,
  findParentCycles,
  findUnknownParents,
  findWrongLevelParents,
  impactsTotal,
  readAsMeant,
  useCaseProblem,
} from './validation';

export function prepareImport(
  records: UseCaseFromFile[],
  permanent: UseCase[],
  techniqueExists: (id: string, domain: string) => boolean,
) {
  const rows = records.map((record) => ({ ...record }) as UseCase);
  rows.forEach(readAsMeant);
  const failed: string[] = [];
  const accepted: UseCase[] = [];
  const ids = new Set(permanent.map((row) => `${row.domain}|${row.id}`));
  const idTaken = (id: string, domain: string) => ids.has(`${domain}|${id}`);

  for (const row of rows) {
    const { id, domain } = row;
    if (row.permanent) {
      if (row.level !== 1 || (id !== 'IN' && id !== 'THR')) {
        failed.push(`Use case "${id}" in domain "${domain}" is marked permanent, which only IN and THR are.`);
      }
      continue;
    }
    const problem = useCaseProblem(row, { idTaken, techniqueExists });
    if (problem) {
      failed.push(problem);
      continue;
    }
    fillInDefaults(row);
    row.uid = uuidv4();
    ids.add(`${domain}|${id}`);
    accepted.push(row);
  }
  // An invalid or duplicate row cannot supply a parent edge for an otherwise valid use case.
  const cycles = findParentCycles(accepted);
  for (const [row, cycle] of cycles) {
    failed.push(`Use case "${row.id}" in domain "${row.domain}" is its own (indirect) parent: ${cycle.join(' → ')}.`);
  }
  const added = accepted.filter((row) => !cycles.has(row));
  const warnings = importWarnings(added, [...permanent, ...added]);
  return { added, result: { imported: added.length, failed, warnings } };
}

function importWarnings(added: UseCase[], useCases: UseCase[]) {
  // Empty template impacts already have red cells in the sheet.
  const impactsFilledIn = (useCase: UseCase) =>
    [useCase.inImpact, useCase.thrImpact, useCase.outImpact].some((impact) => impact != null && impact !== '');
  return [
    ...findUnknownParents(useCases).map(
      ({ useCase, parentId }) =>
        `Use case "${useCase.id}" in domain "${useCase.domain}" has parent "${parentId}", which does not exist.`,
    ),
    ...findWrongLevelParents(useCases).map(({ useCase, parent }) =>
      useCase.level === 1
        ? `Use case "${useCase.id}" in domain "${useCase.domain}" has parent "${parent.id}", while a level 1 use case has no parent; it does not count for "${parent.id}".`
        : `Use case "${useCase.id}" in domain "${useCase.domain}" has parent "${parent.id}" on level ${parent.level}, while its parent should be on level ${useCase.level - 1}; it does not count for "${parent.id}".`,
    ),
    ...added
      .filter((useCase) => useCase.level === 1 && impactsFilledIn(useCase) && impactsTotal(useCase) !== 100)
      .map(
        (useCase) =>
          `Use case "${useCase.id}" in domain "${useCase.domain}" has IN, THROUGH and OUT impacts that add up to ${impactsTotal(useCase)}%, not 100%.`,
      ),
    ...findMultipleParents(added).map(
      ({ useCase, parentIds }) =>
        `Use case "${useCase.id}" in domain "${useCase.domain}" has ${parentIds.length} parents (${parentIds.join(', ')}); PRISMA expects one parent per use case, and counts it under each of them.`,
    ),
  ];
}
