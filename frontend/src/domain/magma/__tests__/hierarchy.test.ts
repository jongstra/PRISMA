import { describe, it, expect } from 'vitest';
import { childCounts, indexChildren } from '../hierarchy';

const useCase = (uid: string, level: number, id: string, parentIds: string[] = [], domain = 'enterprise-attack') => ({
  uid,
  domain,
  level,
  id,
  parentIds,
});

it('indexes only distinct links within the same domain and one level below', () => {
  const parent = useCase('r', 1, 'DOS-1');
  const child = useCase('a', 2, 'A', ['DOS-1', 'DOS-1']);
  const children = indexChildren([
    parent,
    child,
    useCase('b', 3, 'B', ['DOS-1']),
    useCase('c', 2, 'C', ['DOS-1'], 'mobile-attack'),
    useCase('d', 2, 'D', ['DOS-2']),
  ]);
  expect(children(parent)).toEqual([child]);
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
