// The hierarchy of the use cases: a use case's children are the use cases on the level below, in the same domain, that
// list its ID as a parent (a parent on the wrong level does not count, see findWrongLevelParents in validation.ts).

export interface HierarchyUseCase {
  uid: string;
  domain: string;
  level: number;
  id: string;
  parentIds?: string[]; // a list, also when a file had one parent as text (see readAsMeant in validation.ts)
}

// The same links drive the risk calculations, sheet counts, deletion notices and Insights.
export function indexChildren<T extends { domain: string; level: number; id: string; parentIds?: unknown }>(rows: T[]) {
  const key = (domain: string, level: number, id: string) => `${domain}|${level}|${id}`;
  const byParent = new Map<string, T[]>();
  for (const child of rows) {
    if (!Array.isArray(child.parentIds)) continue;
    for (const id of new Set(child.parentIds)) {
      const parent = key(child.domain, child.level - 1, id);
      const children = byParent.get(parent);
      if (children) children.push(child);
      else byParent.set(parent, [child]);
    }
  }
  return (parent: T) => byParent.get(key(parent.domain, parent.level, parent.id)) ?? [];
}

/** The number of child use cases, and of their children, of a use case. */
export interface ChildCount {
  children: number;
  grandChildren: number;
}

/**
 * The number of children and grandchildren of each use case, by uid, counted in one pass. A use case
 * that lists a parent twice counts once, and so does a grandchild under two of its children. When two use cases share
 * an ID, both get the children that name it.
 */
export function childCounts(useCases: HierarchyUseCase[]): Map<string, ChildCount> {
  const children = indexChildren(useCases);
  const counts = new Map<string, ChildCount>();
  for (const useCase of useCases) {
    const own = children(useCase);
    const grandChildren = new Set(own.flatMap(children));
    counts.set(useCase.uid, { children: own.length, grandChildren: grandChildren.size });
  }
  return counts;
}
