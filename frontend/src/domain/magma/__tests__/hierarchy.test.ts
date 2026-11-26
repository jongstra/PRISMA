import { describe, it, expect } from 'vitest';
import { childCounts, isChildOf } from '../hierarchy';

const useCase = (uid: string, level: number, id: string, parentIds: string[] = [], domain = 'enterprise-attack') => ({
  uid,
  domain,
  level,
  id,
  parentIds,
});

describe('isChildOf', () => {
  it('takes a use case on the level below in the same domain that names the other as its parent', () => {
    const parent = useCase('r', 1, 'DOS-1');
    expect(isChildOf(useCase('a', 2, 'A', ['DOS-1']), parent)).toBe(true);
    expect(isChildOf(useCase('b', 3, 'B', ['DOS-1']), parent)).toBe(false); // on the wrong level
    expect(isChildOf(useCase('c', 2, 'C', ['DOS-1'], 'mobile-attack'), parent)).toBe(false);
    expect(isChildOf(useCase('d', 2, 'D', ['DOS-2']), parent)).toBe(false);
  });
});

describe('childCounts', () => {
  it('counts the children on the level below and their children', () => {
    const counts = childCounts([
      useCase('r', 1, 'DOS-1'),
      useCase('a', 2, 'DOS-1-A', ['DOS-1']),
      useCase('b', 2, 'DOS-1-B', ['DOS-1']),
      useCase('x', 3, 'L3-1', ['DOS-1-A']),
      useCase('y', 3, 'L3-2', ['DOS-1-A']),
      useCase('z', 3, 'L3-3', ['DOS-1-B']),
    ]);
    expect(counts.get('r')).toEqual({ children: 2, grandChildren: 3 });
    expect(counts.get('a')).toEqual({ children: 2, grandChildren: 0 });
    expect(counts.get('x')).toEqual({ children: 0, grandChildren: 0 });
  });

  it('leaves out a parent on the wrong level and one in another domain', () => {
    const counts = childCounts([
      useCase('r', 1, 'DOS-1'),
      useCase('wrong', 3, 'L3-1', ['DOS-1']),
      useCase('mobile', 2, 'M-1', ['DOS-1'], 'mobile-attack'),
    ]);
    expect(counts.get('r')).toEqual({ children: 0, grandChildren: 0 });
  });

  it('counts a parent named twice, and a grandchild under two children, once', () => {
    const counts = childCounts([
      useCase('r', 1, 'DOS-1'),
      useCase('a', 2, 'DOS-1-A', ['DOS-1', 'DOS-1']),
      useCase('b', 2, 'DOS-1-B', ['DOS-1']),
      useCase('x', 3, 'L3-1', ['DOS-1-A', 'DOS-1-B']),
    ]);
    expect(counts.get('r')).toEqual({ children: 2, grandChildren: 1 });
  });

  it('gives the children of an ID to each use case with that ID', () => {
    const counts = childCounts([
      useCase('one', 1, 'DOS-1'),
      useCase('two', 1, 'DOS-1'),
      useCase('a', 2, 'A', ['DOS-1']),
    ]);
    expect(counts.get('one')).toEqual({ children: 1, grandChildren: 0 });
    expect(counts.get('two')).toEqual({ children: 1, grandChildren: 0 });
  });
});
