import { describe, it, expect } from 'vitest';
import { canChange, cellState, cellText, emptyValue, indexIds, sortValue } from '../cellRules';
import { USE_CASE_COLUMNS } from '../useCaseColumns';
import type { SheetLevel } from '@/stores/magmaTabs';
import type { UseCase } from '@/domain/magma/useCase';

const column = (level: SheetLevel, field: string) => USE_CASE_COLUMNS[level].find((each) => each.field === field)!;
const domain = 'enterprise-attack';
const rule: UseCase = {
  domain,
  uid: 'rule',
  id: 'R-1',
  name: 'Rule',
  description: '',
  level: 3,
  parentIds: ['UC-1'],
  attackTechniqueId: 'T1059',
  visibilityFromAttackTechniqueOverride: false,
  visibility: '45.00',
  implementation: '70',
  effectiveness: null,
  weight: 0,
  potential: 100,
};
const cumulativeIn: UseCase = { domain, uid: 'in', id: 'IN', name: 'IN', description: '', level: 1, permanent: true };
const businessRisk: UseCase = { domain, uid: 'dos', id: 'DOS-1', name: 'DoS', description: '', level: 1, risk: 37.5 };
const counts = new Map([['dos', { children: 2, grandChildren: 5 }]]);

describe('canChange', () => {
  it('lets typed cells change, but not calculated, locked or not applicable ones', () => {
    expect(canChange(rule, column('L3', 'name'))).toBe(true);
    expect(canChange(rule, column('L3', 'weight'))).toBe(false); // calculated
    expect(canChange(rule, column('L3', 'visibility'))).toBe(false); // from the technique
    expect(canChange({ ...rule, visibilityFromAttackTechniqueOverride: true }, column('L3', 'visibility'))).toBe(true);
    expect(canChange(cumulativeIn, column('L1', 'name'))).toBe(false); // IN and THR are permanent
    expect(canChange(cumulativeIn, column('L1', 'inImpact'))).toBe(false);
    expect(canChange(businessRisk, column('L1', 'inImpact'))).toBe(true);
  });
});

describe('cellText', () => {
  it('gives what a cell shows, the ID of a parent or technique, and yes or no for a switch', () => {
    expect(cellText(rule, column('L3', 'implementation'), counts)).toBe('70');
    expect(cellText({ ...rule, implementation: 1.23e-7 }, column('L3', 'implementation'), counts)).toBe('0.000000123');
    expect(cellText(rule, column('L3', 'effectiveness'), counts)).toBe('');
    expect(cellText(rule, column('L3', 'weight'), counts)).toBe('0.00');
    expect(cellText(rule, column('L3', 'parentIds'), counts)).toBe('UC-1');
    expect(cellText({ ...rule, attackTechniqueId: 'none' }, column('L3', 'attackTechniqueId'), counts)).toBe('');
    expect(cellText(rule, column('L3', 'visibilityFromAttackTechniqueOverride'), counts)).toBe('no');
  });

  it('counts children, and leaves the risk of IN and THR empty', () => {
    expect(cellText(businessRisk, column('L1', 'L1nrChildren'), counts)).toBe('2');
    expect(cellText(businessRisk, column('L1', 'L1nrGrandChildren'), counts)).toBe('5');
    expect(cellText(businessRisk, column('L1', 'risk'), counts)).toBe('37.50');
    expect(cellText({ ...businessRisk, risk: undefined }, column('L1', 'risk'), counts)).toBe('0.00');
    expect(cellText(cumulativeIn, column('L1', 'risk'), counts)).toBe('');
    expect(cellText(cumulativeIn, column('L1', 'L1nrChildren'), counts)).toBe('0');
  });
});

describe('sortValue', () => {
  it('sorts a parent by its IDs, a technique without none, and a count by its number', () => {
    expect(sortValue(rule, column('L3', 'parentIds'), counts)).toBe('UC-1');
    expect(sortValue({ ...rule, attackTechniqueId: 'none' }, column('L3', 'attackTechniqueId'), counts)).toBe('');
    expect(sortValue(businessRisk, column('L1', 'L1nrGrandChildren'), counts)).toBe(5);
    expect(sortValue(rule, column('L3', 'implementation'), counts)).toBe('70');
  });
});

describe('emptyValue', () => {
  it('empties a text or percentage, clears a parent or technique, turns a switch off, and keeps an ID', () => {
    expect(emptyValue(column('L3', 'name'))).toBe('');
    expect(emptyValue(column('L3', 'implementation'))).toBe('');
    expect(emptyValue(column('L3', 'parentIds'))).toEqual(['none']);
    expect(emptyValue(column('L3', 'attackTechniqueId'))).toBe('none');
    expect(emptyValue(column('L3', 'visibilityFromAttackTechniqueOverride'))).toBe(false);
    expect(emptyValue(column('L3', 'id'))).toBeNull();
    expect(emptyValue(column('L3', 'weight'))).toBeNull();
  });
});

describe('cellState', () => {
  const parent: UseCase = { domain, uid: 'uc', id: 'UC-1', name: '', description: '', level: 2, parentIds: ['DOS-1'] };
  const ids = indexIds([cumulativeIn, businessRisk, parent, rule]);

  it('hatches what does not apply, and marks impacts that do not add up to 100', () => {
    expect(cellState(cumulativeIn, column('L1', 'inImpact'), ids)).toBe('not-applicable');
    expect(cellState(cumulativeIn, column('L1', 'risk'), ids)).toBe('not-applicable');
    const impacts = { inImpact: 20, thrImpact: 30, outImpact: 50 };
    expect(cellState({ ...businessRisk, ...impacts }, column('L1', 'inImpact'), ids)).toBe('normal');
    expect(cellState({ ...businessRisk, ...impacts, outImpact: 40 }, column('L1', 'outImpact'), ids)).toBe(
      'needs-attention',
    );
  });

  it('shows calculated cells, IN and THR and a visibility from the technique as locked', () => {
    expect(cellState(businessRisk, column('L1', 'risk'), ids)).toBe('locked');
    expect(cellState(businessRisk, column('L1', 'weight'), ids)).toBe('locked');
    expect(cellState(businessRisk, column('L1', 'L1nrChildren'), ids)).toBe('locked');
    expect(cellState(cumulativeIn, column('L1', 'name'), ids)).toBe('locked');
    expect(cellState(rule, column('L3', 'visibility'), ids)).toBe('locked');
    expect(cellState({ ...rule, visibilityFromAttackTechniqueOverride: true }, column('L3', 'visibility'), ids)).toBe(
      'normal',
    );
  });

  it('marks a duplicate ID, but not on IN or THR, and a parent that is missing or on the wrong level', () => {
    const twice = indexIds([cumulativeIn, { ...businessRisk, id: 'IN' }, rule, { ...rule, uid: 'copy' }]);
    expect(cellState(rule, column('L3', 'id'), twice)).toBe('needs-attention');
    expect(cellState(cumulativeIn, column('L1', 'id'), twice)).toBe('locked');
    expect(cellState(rule, column('L3', 'id'), ids)).toBe('normal');
    expect(cellState(rule, column('L3', 'parentIds'), ids)).toBe('normal');
    expect(cellState({ ...rule, parentIds: ['DOS-1'] }, column('L3', 'parentIds'), ids)).toBe('needs-attention');
    expect(cellState({ ...rule, parentIds: [] }, column('L3', 'parentIds'), ids)).toBe('needs-attention');
  });
});
