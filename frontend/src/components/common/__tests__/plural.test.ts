import { describe, it, expect } from 'vitest';
import { plural } from '../plural';

describe('plural', () => {
  it('uses the singular for one, and the plural for any other count', () => {
    expect([0, 1, 2].map((count) => plural(count, 'group', 'groups'))).toEqual(['0 groups', '1 group', '2 groups']);
  });
});
