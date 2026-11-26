import { describe, it, expect } from 'vitest';
import { canChange, cellText, emptyValue, sortValue } from '../cellRules';
import { USE_CASE_COLUMNS, type SheetLevel } from '../useCaseColumns';
import type { UseCase } from '@/stores/magma';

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
  visibilityFromAttackTechnique: true,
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
