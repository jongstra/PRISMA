import { describe, it, expect } from 'vitest';
import type { UseCase } from '../useCase';
import {
  fillInDefaults,
  findMultipleParents,
  findParentCycles,
  findUnknownParents,
  percentageProblem,
  useCaseProblem,
  type UseCaseChecks,
} from '../validation';

const DOMAIN = 'enterprise-attack';
const useCase = (id: string, parentIds: unknown = [], domain = DOMAIN) => ({ domain, id, parentIds });

describe('percentageProblem', () => {
  it('accepts empty values and numbers from 0 to 100, also typed as text', () => {
    for (const value of [undefined, null, '', 0, 50, 100, 12.5, '50', ' 75 ']) {
      expect(percentageProblem(value), String(value)).toBeNull();
    }
  });

  it('rejects text, out-of-range numbers and other types', () => {
    for (const value of ['abc', '0x5F', '1e2', '72,5', -5, 150, 100.01, NaN, Infinity, true, [50], {}]) {
      expect(percentageProblem(value), String(value)).toBe('it must be a number from 0 to 100');
    }
  });
});

describe('useCaseProblem', () => {
  // DOS-1 is taken in Enterprise, and T1566 is the only technique there.
  const checks: UseCaseChecks = {
    idTaken: (id, domain) => id === 'DOS-1' && domain === DOMAIN,
    techniqueExists: (techniqueId, domain) => techniqueId === 'T1566' && domain === DOMAIN,
  };
  const problemOf = (fields: Record<string, unknown>) =>
    useCaseProblem({ domain: DOMAIN, id: 'R-1', level: 3, ...fields } as unknown as UseCase, checks);

  it('accepts a complete use case, and one that leaves out what fillInDefaults fills in', () => {
    expect(
      problemOf({ attackTechniqueId: 'T1566', visibilityFromAttackTechniqueOverride: true, visibility: '45' }),
    ).toBeNull();
    expect(problemOf({})).toBeNull();
    expect(
      problemOf({ attackTechniqueId: 'none', visibilityFromAttackTechniqueOverride: 0, inImpact: NaN }),
    ).toBeNull();
    expect(problemOf({ id: 'DOS-1', domain: 'mobile-attack' })).toBeNull(); // an ID is only taken in its own domain
  });

  it('says why a use case cannot be added, the first problem only', () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ domain: 'pre-attack' }, 'Use case domain "pre-attack" is not supported. Please use one of:'],
      [{ id: '' }, 'The use case has no ID.'],
      [{ id: 'R 1' }, 'The ID "R 1" is not valid: an ID cannot contain spaces or commas.'],
      [{ parentIds: [{}] }, 'The parent {} of use case "R-1" is not valid'],
      [{ id: 'DOS-1' }, 'Use case with id "DOS-1" in domain "enterprise-attack" already exists.'],
      [{ level: undefined }, 'No use case level found.'],
      [{ name: 7 }, 'requires text for name'],
      [{ description: {} }, 'requires text for description'],
      [{ dataSource: true }, 'requires text for dataSource'],
      [{ attackTechniqueId: ['T1059'] }, 'requires text for attackTechniqueId'],
      [{ level: 4 }, 'Use case level is incorrect.'],
      [{ visibility: 150 }, 'Use case "R-1" in domain "enterprise-attack": visibility "150" is not valid;'],
      [{ visibilityFromAttackTechniqueOverride: 'yes' }, 'Use case has an invalid (non-boolean) value'],
      [{ attackTechniqueId: 'T9999' }, 'Use case attackTechniqueId "T9999" does not exist in the specified domain.'],
      [{ domain: 'pre-attack', level: 4 }, 'Use case domain "pre-attack" is not supported.'],
    ];
    for (const [fields, problem] of cases) {
      expect(problemOf(fields), JSON.stringify(fields)).toContain(problem);
    }
  });

  it('shows the use case as it is in the file in its problem', () => {
    expect(problemOf({ level: 4 })).toMatch(/Use case: \{"domain":"enterprise-attack","id":"R-1","level":4\}$/);
  });
});

describe('fillInDefaults', () => {
  it('leaves out an empty percentage saved as NaN, turns Override off unless it is on, and gives no technique as none', () => {
    const useCase = { domain: DOMAIN, id: 'R-1', level: 1, inImpact: NaN, thrImpact: 50 } as unknown as UseCase;
    fillInDefaults(useCase);
    expect(useCase).toEqual({
      domain: DOMAIN,
      id: 'R-1',
      level: 1,
      name: '',
      description: '',
      thrImpact: 50,
      visibilityFromAttackTechniqueOverride: false,
      attackTechniqueId: 'none',
    });
  });

  it('keeps what is filled in', () => {
    const fields = {
      name: 'Rule',
      description: 'Details',
      visibilityFromAttackTechniqueOverride: true,
      attackTechniqueId: 'T1566',
      visibility: '45',
    };
    const useCase = { domain: DOMAIN, id: 'R-1', level: 3, ...fields } as UseCase;
    fillInDefaults(useCase);
    expect(useCase).toEqual({ domain: DOMAIN, id: 'R-1', level: 3, ...fields });
  });
});

describe('findParentCycles', () => {
  it('finds a use case that is its own parent', () => {
    const self = useCase('X', ['X']);
    expect(findParentCycles([self]).get(self)).toEqual(['X', 'X']);
  });

  it('finds indirect cycles, for every use case in the cycle', () => {
    const a = useCase('A', ['B']);
    const b = useCase('B', ['C']);
    const c = useCase('C', ['A']);
    const cycles = findParentCycles([a, b, c, useCase('D', ['A'])]);
    expect(cycles.get(a)).toEqual(['A', 'B', 'C', 'A']);
    expect(cycles.get(b)).toEqual(['B', 'C', 'A', 'B']);
    expect(cycles.size).toBe(3); // D only points into the cycle; it is not part of it.
  });

  it('does not report normal hierarchies, multiple parents or other domains', () => {
    const useCases = [
      useCase('DOS'),
      useCase('DOS-1', ['DOS']),
      useCase('DOS-1-1', ['DOS-1']),
      useCase('BOTH', ['DOS-1', 'DOS']),
      useCase('X', ['Y'], 'mobile-attack'),
      useCase('Y', ['X'], 'ics-attack'),
      useCase('Z', 'not a list'),
      useCase('N', ['none']),
    ];
    expect(findParentCycles(useCases).size).toBe(0);
  });
});

describe('findUnknownParents', () => {
  it('lists parent IDs that do not exist in the same domain, ignoring "none"', () => {
    const typo = useCase('DOS-1-1', ['DOS-l']);
    const otherDomain = useCase('M-1', ['DOS'], 'mobile-attack');
    const result = findUnknownParents([
      useCase('DOS'),
      useCase('DOS-1', ['DOS']),
      typo,
      otherDomain,
      useCase('N', ['none']),
    ]);
    expect(result).toEqual([
      { useCase: typo, parentId: 'DOS-l' },
      { useCase: otherDomain, parentId: 'DOS' },
    ]);
  });
});

describe('findMultipleParents', () => {
  it('lists use cases with more than one parent, ignoring "none"', () => {
    const two = useCase('DOS-1-1', ['DOS-1', 'FIN-1']);
    const result = findMultipleParents([useCase('A', ['DOS-1']), two, useCase('B', ['DOS-1', 'none']), useCase('C')]);
    expect(result).toEqual([{ useCase: two, parentIds: ['DOS-1', 'FIN-1'] }]);
  });
});
