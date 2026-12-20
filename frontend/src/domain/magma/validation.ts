// Validation of MaGMa use cases, for example when they are imported from a YAML file.

import { SUPPORTED_DOMAINS } from '@/domain/domains';
import { hasTechnique, TYPED_PERCENTAGES, type UseCase } from './useCase';

export interface UseCaseReference {
  domain: string;
  id: string;
  level?: number;
  parentIds?: unknown;
}

/** The parent IDs of a use case. 'none' is what the editor stores when "None" is selected as parent. */
function parentIdsOf(useCase: UseCaseReference): string[] {
  return Array.isArray(useCase.parentIds)
    ? useCase.parentIds.filter((id): id is string => typeof id === 'string' && id !== '' && id !== 'none')
    : [];
}

/**
 * Reads what is clearly meant in a use case from a file written by hand or by another script, in place: an ID written
 * as a number (id: 123) is text, a parent written as text or a number (parentIds: DOS-1) is a list of one, an empty
 * parent is no parent, and spaces around an ID go, as in the sheets. What is still not valid is refused when the use
 * case is added (see useCaseProblem).
 */
export function readAsMeant(useCase: { id?: unknown; parentIds?: unknown }): void {
  const asText = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER
      ? String(value)
      : typeof value === 'string'
        ? value.trim()
        : value;
  if (typeof useCase.id === 'number' || typeof useCase.id === 'string') {
    useCase.id = asText(useCase.id);
  }
  const parents = useCase.parentIds;
  if (parents === null || (typeof parents === 'string' && parents.trim() === '')) {
    delete useCase.parentIds;
  } else if (typeof parents === 'string' || typeof parents === 'number') {
    useCase.parentIds = [asText(parents)];
  } else if (Array.isArray(parents)) {
    const ids = [...new Set(parents.map(asText))];
    const linked = ids.filter((id) => id !== '' && id !== 'none');
    useCase.parentIds = linked.length ? linked : ids;
  }
}

/**
 * Why the ID of a use case from a file is not valid, or null when it is: an ID is text without spaces or commas (IDs are
 * references, also in the lists of the Excel template), and not "none", which means no parent. The sheets refuse the
 * same IDs.
 */
function idProblem(id: unknown): string | null {
  const reason =
    typeof id !== 'string'
      ? 'an ID is text, such as DOS-1'
      : id === 'none'
        ? 'none means no parent'
        : /[\s,]/.test(id)
          ? 'an ID cannot contain spaces or commas'
          : null;
  return reason && `The ID ${JSON.stringify(id)} is not valid: ${reason}.`;
}

/** Why the parent of a use case from a file is not valid, or null when it is: a list of IDs, or none. */
function parentProblem(useCase: { id: string; parentIds?: unknown }): string | null {
  const parents = useCase.parentIds;
  const wrong = Array.isArray(parents) ? parents.find((parent) => typeof parent !== 'string') : parents;
  return wrong === undefined
    ? null
    : `The parent ${JSON.stringify(wrong)} of use case "${useCase.id}" is not valid: a parent is an ID, such as DOS-1.`;
}

/**
 * Checks a percentage (visibility, implementation, effectiveness, IN/THR/OUT impact). It may be empty, or a number from
 * 0 to 100, also when typed as text ("50"). Returns a description of the problem, or null when the value is valid.
 */
export function percentageProblem(value: unknown): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  // Text is read as a plain number with a decimal point ("72.5"), not as hexadecimal ("0x5F") or with an exponent.
  const number =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^\s*(\d+(\.\d*)?|\.\d+)\s*$/.test(value)
        ? Number(value)
        : NaN;
  if (!Number.isFinite(number) || number < 0 || number > 100) {
    return 'it must be a number from 0 to 100';
  }
  return null;
}

/** What checking a use case from a file needs to know about the other use cases and the ATT&CK catalog. */
export interface UseCaseChecks {
  idTaken: (id: string, domain: string) => boolean; // another use case in the domain has this ID
  techniqueExists: (techniqueId: string, domain: string) => boolean; // the catalog of the domain has this technique
}

/**
 * Why a use case from a file cannot be added, or null when it can. Its domain is supported, its ID is valid and not taken
 * in the domain, its parents are IDs, its level is 1, 2 or 3, its percentages are empty or a number from 0 to 100 (an
 * empty one saved as NaN by older versions of PRISMA too), Override is on or off (or left out), and a technique exists in
 * the domain. First readAsMeant reads what is clearly meant; once the use case passes, fillInDefaults fills in the rest.
 */
export function useCaseProblem(useCase: UseCase, { idTaken, techniqueExists }: UseCaseChecks): string | null {
  const { domain, id, level } = useCase;
  // YAML may already have rounded an unquoted integer. Never link it to a different case.
  if (
    [id, ...(Array.isArray(useCase.parentIds) ? useCase.parentIds : [])].some(
      (value) => typeof value === 'number' && Math.abs(value) > Number.MAX_SAFE_INTEGER,
    )
  ) {
    return `A numeric ID in "${domain}" is too large to read exactly. Quote large IDs and parent IDs in YAML.`;
  }
  const asText = () => `Use case: ${JSON.stringify(useCase)}`;
  if (!SUPPORTED_DOMAINS.includes(domain)) {
    const domains = SUPPORTED_DOMAINS.map((supported) => `'${supported}'`).join(', ');
    return `Use case domain "${domain}" is not supported. Please use one of: ${domains}. ${asText()}`;
  }
  if (!id) {
    return `The use case has no ID. ${asText()}`;
  }
  const idOrParentProblem = idProblem(id) ?? parentProblem(useCase);
  if (idOrParentProblem) {
    return idOrParentProblem;
  }
  if (idTaken(id, domain)) {
    return `Use case with id "${id}" in domain "${domain}" already exists. ${asText()}`;
  }
  if (!level) {
    return `No use case level found. ${asText()}`;
  }
  if (level !== 1 && level !== 2 && level !== 3) {
    return `Use case level is incorrect. ${asText()}`;
  }
  for (const field of ['name', 'description', 'dataSource', 'attackTechniqueId'] as const) {
    if (useCase[field] != null && typeof useCase[field] !== 'string') {
      return `Use case "${id}" in domain "${domain}" requires text for ${field}.`;
    }
  }
  for (const field of TYPED_PERCENTAGES) {
    const value = useCase[field];
    const problem = Number.isNaN(value) ? null : percentageProblem(value);
    if (problem) {
      return `Use case "${id}" in domain "${domain}": ${field} "${value}" is not valid; ${problem}.`;
    }
  }
  const override = useCase.visibilityFromAttackTechniqueOverride;
  if (override && typeof override !== 'boolean') {
    return `Use case has an invalid (non-boolean) value for property visibilityFromAttackTechniqueOverride. ${asText()}`;
  }
  if (hasTechnique(useCase) && !techniqueExists(useCase.attackTechniqueId, domain)) {
    return `Use case attackTechniqueId "${useCase.attackTechniqueId}" does not exist in the specified domain. ${asText()}`;
  }
  return null;
}

/**
 * Fills in, in place, what a use case from a file may leave out, once it passed useCaseProblem: an empty percentage saved
 * as NaN by older versions of PRISMA is left out, Override is off unless it is on, and without a technique the
 * technique is 'none'.
 */
export function fillInDefaults(useCase: UseCase): void {
  for (const field of TYPED_PERCENTAGES) {
    if (Number.isNaN(useCase[field])) {
      delete useCase[field];
    }
  }
  useCase.name ??= '';
  useCase.description ??= '';
  useCase.visibilityFromAttackTechniqueOverride ||= false;
  useCase.attackTechniqueId ||= 'none';
}

/**
 * Finds the use cases that are their own parent, directly or via other use cases (A → B → A). Their values cannot be
 * calculated. Returns, per such use case, the path back to itself.
 */
export function findParentCycles<T extends UseCaseReference>(useCases: T[]): Map<T, string[]> {
  const key = (domain: string, id: string) => `${domain}|${id}`;
  const useCasesById = new Map<string, T[]>();
  for (const useCase of useCases) {
    const k = key(useCase.domain, useCase.id);
    if (!useCasesById.has(k)) {
      useCasesById.set(k, []);
    }
    useCasesById.get(k)!.push(useCase);
  }

  const cycles = new Map<T, string[]>();
  for (const start of useCases) {
    // Follow the parents from the start use case; reaching its own ID again means a cycle.
    const seen = new Set<T>();
    const stack: { useCase: T; path: string[] }[] = [{ useCase: start, path: [start.id] }];
    search: while (stack.length > 0) {
      const { useCase, path } = stack.pop()!;
      for (const parentId of parentIdsOf(useCase)) {
        if (parentId === start.id) {
          cycles.set(start, [...path, parentId]);
          break search;
        }
        for (const parent of useCasesById.get(key(start.domain, parentId)) ?? []) {
          if (!seen.has(parent)) {
            seen.add(parent);
            stack.push({ useCase: parent, path: [...path, parentId] });
          }
        }
      }
    }
  }
  return cycles;
}

/** Lists the parent IDs that do not exist in the use case's domain. */
export function findUnknownParents<T extends UseCaseReference>(useCases: T[]): { useCase: T; parentId: string }[] {
  const ids = new Set(useCases.map((useCase) => `${useCase.domain}|${useCase.id}`));
  return useCases.flatMap((useCase) =>
    parentIdsOf(useCase)
      .filter((parentId) => !ids.has(`${useCase.domain}|${parentId}`))
      .map((parentId) => ({ useCase, parentId })),
  );
}

/**
 * Lists the use cases with more than one parent. PRISMA expects one parent per use case (the MaGMa documentation splits
 * a detection rule into separate use cases instead); such a use case is counted under each of its parents.
 */
export function findMultipleParents<T extends UseCaseReference>(useCases: T[]): { useCase: T; parentIds: string[] }[] {
  return useCases
    .map((useCase) => ({ useCase, parentIds: parentIdsOf(useCase) }))
    .filter(({ parentIds }) => parentIds.length > 1);
}

/**
 * Lists the parents that are not on the level above the use case: an L3 use case directly under an L1, or an L1 use case
 * with a parent. Such a parent does not count the use case in its scores, as if the parent did not exist.
 */
export function findWrongLevelParents<T extends UseCaseReference>(useCases: T[]): { useCase: T; parent: T }[] {
  const byId = new Map<string, T[]>();
  for (const useCase of useCases) {
    const key = `${useCase.domain}|${useCase.id}`;
    byId.set(key, [...(byId.get(key) ?? []), useCase]);
  }
  return useCases.flatMap((useCase) =>
    parentIdsOf(useCase)
      .flatMap((parentId) => byId.get(`${useCase.domain}|${parentId}`) ?? [])
      .filter((parent) => parent.level !== (useCase.level ?? 0) - 1)
      .map((parent) => ({ useCase, parent })),
  );
}

/** The IN, THROUGH and OUT impacts of an L1 use case added up, in %; empty ones count as 0. */
export function impactsTotal(useCase: { inImpact?: unknown; thrImpact?: unknown; outImpact?: unknown }): number {
  const total = [useCase.inImpact, useCase.thrImpact, useCase.outImpact].reduce<number>(
    (sum, impact) => sum + (Number(impact) || 0),
    0,
  );
  return Math.round(total * 100) / 100; // 33.3 + 33.3 + 33.4 is 100
}
