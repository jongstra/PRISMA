// The hierarchy of the use cases: a use case's children are the use cases on the level below, in the same domain, that
// list its ID as a parent (a parent on the wrong level does not count, see findWrongLevelParents in validation.ts).

export interface HierarchyUseCase {
  uid: string;
  domain: string;
  level: number;
  id: string;
  parentIds?: string[]; // a list, also when a file had one parent as text (see readAsMeant in validation.ts)
}

/** Whether a use case is a child of another: in the same domain, on the level below, with the other's ID as a parent. */
export const isChildOf = (child: HierarchyUseCase, parent: HierarchyUseCase) =>
  child.domain === parent.domain && child.level === parent.level + 1 && (child.parentIds ?? []).includes(parent.id);

/** The number of child use cases, and of their children, of a use case. */
export interface ChildCount {
  children: number;
  grandChildren: number;
}

/**
 * The number of children and grandchildren of each use case (see isChildOf), by uid, counted in one pass. A use case that lists a parent
 * twice counts once, and so does a grandchild under two of its children. When two use cases share an ID, both get the
 * children that name it.
 */
export function childCounts(useCases: HierarchyUseCase[]): Map<string, ChildCount> {
  const place = (domain: string, level: number, id: string) => `${domain}|${level}|${id}`;
  const byPlace = new Map<string, HierarchyUseCase[]>();
  for (const useCase of useCases) {
    const key = place(useCase.domain, useCase.level, useCase.id);
    byPlace.set(key, [...(byPlace.get(key) ?? []), useCase]);
  }

  const children = new Map<HierarchyUseCase, Set<HierarchyUseCase>>();
  for (const child of useCases) {
    for (const parentId of child.parentIds ?? []) {
      for (const parent of byPlace.get(place(child.domain, child.level - 1, parentId)) ?? []) {
        children.set(parent, (children.get(parent) ?? new Set()).add(child));
      }
    }
  }

  const counts = new Map<string, ChildCount>();
  for (const useCase of useCases) {
    const own = [...(children.get(useCase) ?? [])];
    const grandChildren = new Set(own.flatMap((child) => [...(children.get(child) ?? [])]));
    counts.set(useCase.uid, { children: own.length, grandChildren: grandChildren.size });
  }
  return counts;
}
