import { defineStore } from 'pinia';
import {
  emptyHistory,
  endGroup,
  inOpenGroup,
  recordStep,
  redoStep,
  undoStep,
  type History,
  type Place,
  type Step,
} from './undoHistory';
import { v4 as uuidv4 } from 'uuid';
import { tacticsStore } from '@/stores/tactics';
import { recalculateUseCases } from '@/domain/magma/calculations';
import { isChildOf } from '@/domain/magma/hierarchy';
import {
  visibilityFromTechnique,
  type TypedPercentage,
  type UseCase,
  type UseCaseFromFile,
} from '@/domain/magma/useCase';
import { prepareImport } from '@/domain/magma/import';
import { exportNumber, magmaFileDomains } from '@/io/magmaFile';
import { SUPPORTED_DOMAINS } from '@/domain/domains';
import type { MagmaTab, SheetLevel, SheetSort } from './magmaTabs';

// The fields that can be changed in the sheets.
type UpdatedFields = Partial<
  Pick<
    UseCase,
    | 'name'
    | 'id'
    | 'description'
    | 'dataSource'
    | 'parentIds'
    | 'attackTechniqueId'
    | 'visibilityFromAttackTechniqueOverride'
    | TypedPercentage
  >
>;

// Takes the visibility of a use case from its ATT&CK technique when it comes from there (see visibilityFromTechnique):
// the technique's visibility in the loaded DeTT&CT file, as text with two decimals (none counts as 0).
function takeTechniqueVisibility(useCase: UseCase) {
  if (visibilityFromTechnique(useCase)) {
    const percentage = tacticsStore().getDomainTechniqueVisibilityPercentageById(
      useCase.attackTechniqueId,
      useCase.domain,
    );
    useCase.visibility = Number(percentage).toFixed(2);
  }
}

export const magmaStore = defineStore('magma', {
  state: () => ({
    useCases: [] as UseCase[],
    activeTab: 'L1' as MagmaTab,
    heatmapVisibility: true,
    heatmapImplementation: true,
    heatmapEffectiveness: true,
    heatmapFilterValue: 0,
    heatmapSearchQuery: '' as string,
    heatmapOnlyWithUseCases: false, // the heatmap only shows the techniques with L3 use cases
    savedUseCases: {} as Record<string, string>, // last saved input per domain
    sheetSorts: {} as Partial<Record<SheetLevel, SheetSort | null>>, // the column each sheet is sorted by
    history: emptyHistory<string>(), // the undo history: copies of the use cases (as JSON) from before each change
  }),

  getters: {
    // What undo and redo would change, such as 'Implementation of DOS-1-B', or null when there is nothing to undo or redo.
    undoDescription: (state) => state.history.undo.at(-1)?.description ?? null,
    redoDescription: (state) => state.history.redo.at(-1)?.description ?? null,

    // A use case by its ID, which is unique in its domain (IN and THR are in every domain), or by its uid, which is
    // unique among all use cases.
    getUseCaseById(state) {
      return (id: string, domain: string) =>
        state.useCases.find((useCase) => useCase.id === id && useCase.domain === domain);
    },
    getUseCaseByUid(state) {
      return (uid: string) => state.useCases.find((useCase) => useCase.uid === uid);
    },
    // The use cases on a level (1, 2 or 3), in a domain or in all domains.
    useCasesOnLevel(state) {
      return (level: number, domain?: string) =>
        state.useCases.filter((useCase) => useCase.level === level && (!domain || useCase.domain === domain));
    },
    // In the order of the domains, then by ID with the numbers in it in order (L3-2 before L3-10), the same on every
    // computer (English rules).
    domainSortedUseCases(state) {
      const order = (useCase: UseCase) => SUPPORTED_DOMAINS.indexOf(useCase.domain);
      return state.useCases
        .slice()
        .sort((a, b) => order(a) - order(b) || a.id.localeCompare(b.id, 'en', { numeric: true }));
    },
    // Never assign an automatic ID to an existing row or an unresolved parent reference.
    reservedIds(state) {
      return (domain: string) =>
        new Set(
          state.useCases.filter((row) => row.domain === domain).flatMap((row) => [row.id, ...(row.parentIds ?? [])]),
        );
    },
    // The children of a use case (see isChildOf in domain/magma/hierarchy.ts).
    getChildUseCases(state) {
      return (useCase: UseCase) => state.useCases.filter((child) => isChildOf(child, useCase));
    },
    // The use cases in a domain that name an ID as their parent, whatever their level: a rename moves them all along,
    // also one on the wrong level (which does not count for that parent, see getChildUseCases).
    useCasesWithParent(state) {
      return (id: string, domain: string) =>
        state.useCases.filter(
          (useCase) => useCase.domain === domain && Array.isArray(useCase.parentIds) && useCase.parentIds.includes(id),
        );
    },
    getGrandChildUseCases() {
      return (useCase: UseCase) => {
        // A rule with two parents under the same use case is listed once.
        const grandChildUseCases = this.getChildUseCases(useCase).flatMap((child) => this.getChildUseCases(child));
        return [...new Set(grandChildUseCases)];
      };
    },
    // The L3 use cases in a domain that detect a technique or one of its sub-techniques (e.g. T1566 and T1566.001).
    l3UseCasesForTechnique(state) {
      return (techniqueId: string, domain: string) =>
        state.useCases.filter(
          (useCase) =>
            useCase.level === 3 &&
            useCase.domain === domain &&
            (useCase.attackTechniqueId === techniqueId || useCase.attackTechniqueId?.startsWith(`${techniqueId}.`)),
        );
    },
  },

  actions: {
    // Adds an empty use case on a level of a domain, with the next free number on that level as its ID (L3-7).
    addNewUseCase(level: number, domain: string) {
      const reserved = this.reservedIds(domain);
      const prefix = `L${level}-`;
      let next = 1;
      for (const id of reserved) {
        if (!id.startsWith(prefix)) continue;
        const suffix = Number(id.slice(prefix.length));
        if (Number.isSafeInteger(suffix) && suffix < Number.MAX_SAFE_INTEGER) next = Math.max(next, suffix + 1);
      }
      if (reserved.has(prefix + next)) {
        next = 1;
        while (reserved.has(prefix + next)) next++;
      }
      const useCase: UseCase = {
        domain,
        level,
        id: prefix + next,
        name: '',
        description: '',
        attackTechniqueId: 'none',
        visibilityFromAttackTechniqueOverride: false,
        visibility: null,
        implementation: null,
        effectiveness: null,
        weight: 0,
        potential: 100,
        uid: uuidv4(),
      };

      // Default IN/THR/OUT impacts of 100/0/0, which add up to 100% (so the cells do not turn red). Only for level 1 use cases.
      if (level === 1) {
        useCase.inImpact = 100;
        useCase.thrImpact = 0;
        useCase.outImpact = 0;
      }

      // Add the new use case to the store, and recalculate (a new L1 use case gets a risk straight away).
      this.useCases.push(useCase);
      this.recalculateAll();
    },

    // Removes the use cases, and recalculates the values that depended on them once, also for a whole sheet. Their
    // child use cases are kept and lose their parent; the sheet says which (see useSheetDelete.ts).
    removeUseCasesByUid(uids: string[]) {
      const byUid = new Map(this.useCases.map((row) => [row.uid, row]));
      const removed = new Set<string>();
      for (const uid of uids) {
        const row = byUid.get(uid);
        if (!row) throw new Error(`No use case with uid "${uid}" exists.`);
        removed.add(`${row.domain}|${row.id}`);
      }
      for (const uid of uids) byUid.delete(uid);
      this.useCases = [...byUid.values()];
      for (const row of this.useCases) {
        if (!row.parentIds?.some((id) => removed.has(`${row.domain}|${id}`))) continue;
        row.parentIds = row.parentIds.filter((id) => !removed.has(`${row.domain}|${id}`));
        if (!row.parentIds.length) delete row.parentIds;
      }
      this.recalculateAll();
    },

    // Why renaming a use case to newId is refused, or null when it can be renamed (also when the ID stays the same).
    renameProblem(uid: string, newId: string, renamedUids: string[] = []): string | null {
      const useCase = this.getUseCaseByUid(uid);
      if (!useCase) {
        return `No use case with uid "${uid}" exists.`;
      }
      if (useCase.permanent) {
        return `Use case "${useCase.id}" cannot be renamed.`;
      }
      const id = newId.trim();
      if (id === '') {
        return 'The ID of a use case cannot be empty.';
      }
      // IDs are references: in the parent column, and as comma-separated lists in the MaGMa Excel file.
      if (/[\s,]/.test(id)) {
        return 'An ID cannot contain spaces or commas.';
      }
      if (id === useCase.id) {
        return null;
      }
      // An ID that another use case gives up in the same rename (renamedUids) is free.
      const holder = this.getUseCaseById(id, useCase.domain);
      if (id === 'none' || (holder && !renamedUids.includes(holder.uid))) {
        return `A use case with ID "${id}" already exists in this domain. Choose another ID.`;
      }
      return null;
    },

    // Rename a use case. Its child use cases (in the same domain) move along to the new ID. Returns a message explaining
    // why the rename is refused (see renameProblem), or null when the use case was renamed.
    renameUseCase(uid: string, newId: string): string | null {
      const problem = this.renameProblem(uid, newId);
      const useCase = this.getUseCaseByUid(uid);
      const id = newId.trim();
      if (problem || !useCase || id === useCase.id) {
        return problem;
      }

      // Move the children along, unless another use case still has the old ID (then they keep that parent).
      const oldId = useCase.id;
      const oldIdStillUsed = this.useCases.some(
        (other) => other !== useCase && other.domain === useCase.domain && other.id === oldId,
      );
      useCase.id = id;
      if (!oldIdStillUsed) {
        for (const child of this.useCasesWithParent(oldId, useCase.domain)) {
          child.parentIds = child.parentIds!.map((parentId) => (parentId === oldId ? id : parentId));
        }
      }
      this.recalculateAll();
      return null;
    },

    // Renames several use cases in one go, such as a selection that gets lettered IDs (THR-1-E, THR-1-F …): a new ID may
    // be the old ID of another one of them. Their children move along. Returns why it is refused (then nothing is
    // renamed), or null.
    renameUseCases(renames: { uid: string; id: string }[]): string | null {
      const uids = renames.map((rename) => rename.uid);
      const newIds = renames.map((rename) => rename.id.trim());
      for (const [index, rename] of renames.entries()) {
        const problem = this.renameProblem(rename.uid, rename.id, uids);
        if (problem) {
          return problem;
        }
        if (newIds.indexOf(newIds[index]!) !== index) {
          return `A use case with ID "${newIds[index]}" already exists in this domain. Choose another ID.`;
        }
      }

      // The children are found by the old IDs, before any of them changes.
      const useCases = uids.map((uid) => this.getUseCaseByUid(uid)!);
      const newIdOf = new Map(useCases.map((useCase, index) => [useCase.id, newIds[index]!]));
      const children = new Set(useCases.flatMap((useCase) => this.useCasesWithParent(useCase.id, useCase.domain)));
      useCases.forEach((useCase, index) => {
        useCase.id = newIds[index]!;
      });
      for (const child of children) {
        child.parentIds = child.parentIds!.map((parentId) => newIdOf.get(parentId) ?? parentId);
      }
      this.recalculateAll();
      return null;
    },

    // Recalculate the derived values (weight, potential, L1/L2 averages and L1 risks) of all use cases in all domains,
    // children before parents (see domain/magma/calculations.ts). Recalculating everything after each change ensures
    // that no dependent value can stay outdated, for example a business risk after a change under cumulative IN.
    recalculateAll() {
      recalculateUseCases(this.useCases);
    },

    // Changes fields of a use case. A new technique, or Override turned off, takes the visibility from the technique (see
    // takeTechniqueVisibility). Everything is recalculated; this also covers the old and new parents when the parents
    // changed.
    updateUseCase(uid: string, updatedFields: UpdatedFields) {
      const useCase = this.getUseCaseByUid(uid);
      if (useCase) {
        Object.assign(useCase, updatedFields);
        if ('attackTechniqueId' in updatedFields || 'visibilityFromAttackTechniqueOverride' in updatedFields) {
          takeTechniqueVisibility(useCase);
        }
        this.recalculateAll();
      }
    },

    // Takes the visibility of the L3 use cases from their techniques again, after another DeTT&CT file was loaded (see
    // takeTechniqueVisibility), and recalculates.
    refreshTechniqueVisibilities() {
      this.useCasesOnLevel(3).forEach(takeTechniqueVisibility);
      this.recalculateAll();
    },

    // Stage the replacement on copies, including IN and THR, so cancellation and failed validation leave no changes.
    prepareLoad(records: UseCaseFromFile[]) {
      const tactics = tacticsStore();
      if (!tactics.dataLoaded) throw new Error('Wait for the ATT&CK catalog to load.');
      const permanent = this.useCases.filter((row) => row.permanent);
      const { added, result } = prepareImport(
        records,
        permanent,
        (id, domain) => tactics.techniquesByDomain.get(domain)?.has(id) ?? false,
      );
      const domains = magmaFileDomains(added);
      const defaults = permanent.filter((row) => domains.includes(row.domain)).map((row) => ({ ...row }));
      added.forEach(takeTechniqueVisibility);
      const rows = [...defaults, ...added];
      recalculateUseCases(rows);
      return { domains, rows, result };
    },

    loadUseCases({ domains, rows }: { domains: string[]; rows: UseCase[] }) {
      if (!domains.length) return;
      this.useCases = [...this.useCases.filter((row) => !domains.includes(row.domain)), ...rows];
      this.markAsSaved(domains);
      this.sheetSorts = {};
      const kept = (step: Step<string>) => !domains.includes(step.place.domain);
      this.history = { undo: this.history.undo.filter(kept), redo: this.history.redo.filter(kept), group: null };
    },

    // Each edit affects just one domain. Undo must leave later imports into other domains intact.
    snapshot(domain: string) {
      return JSON.stringify(this.useCases.filter((row) => row.domain === domain));
    },

    // Undo and redo (see undoHistory.ts). The sheets call recordStep before each change, with a description of it and, for
    // typing in a cell, the cell as group: the keystrokes in one cell make one step, until the cell is left (endStepGroup).
    // The step remembers the sheet and domain of the change; undo and redo show them, so the change can be seen.
    recordStep(description: string, group: string | null = null) {
      if (inOpenGroup(this.history, group)) {
        return;
      }
      const place: Place = { tab: this.activeTab, domain: tacticsStore().domain };
      this.history = recordStep(this.history, { state: this.snapshot(place.domain), description, place }, group);
    },

    endStepGroup() {
      this.history = endGroup(this.history);
    },

    undo() {
      const result = undoStep(this.history, this.snapshot);
      if (result) {
        this.restoreStep(result);
      }
    },

    redo() {
      const result = redoStep(this.history, this.snapshot);
      if (result) {
        this.restoreStep(result);
      }
    },

    // Puts back the use cases of an undone or redone step, with the visibility of their techniques from the DeTT&CT file
    // that is loaded now, recalculates, and shows the sheet and domain of the step.
    restoreStep({ step, history }: { step: Step<string>; history: History<string> }) {
      this.history = history;
      this.useCases = [...this.useCases.filter((row) => row.domain !== step.place.domain), ...JSON.parse(step.state)];
      this.refreshTechniqueVisibilities();
      this.activeTab = step.place.tab;
      tacticsStore().setDomain(step.place.domain);
    },

    // What the user entered, without what PRISMA calculates (such as a visibility taken from the DeTT&CT file, weights
    // and the values of L1 and L2), so that loading another DeTT&CT file does not count as an unsaved change.
    userInput(domain: string) {
      return JSON.stringify(
        this.domainSortedUseCases
          .filter((useCase) => !useCase.permanent && useCase.domain === domain)
          .map((useCase) => {
            const visibilityEntered = useCase.level === 3 && !visibilityFromTechnique(useCase);
            return {
              domain: useCase.domain,
              level: useCase.level,
              id: useCase.id,
              name: useCase.name,
              description: useCase.description,
              parentIds: useCase.parentIds,
              dataSource: useCase.dataSource,
              attackTechniqueId: useCase.attackTechniqueId,
              visibilityFromAttackTechniqueOverride: useCase.visibilityFromAttackTechniqueOverride,
              visibility: visibilityEntered ? exportNumber(useCase.visibility) : undefined,
              implementation: useCase.level === 3 ? exportNumber(useCase.implementation) : undefined,
              effectiveness: useCase.level === 3 ? exportNumber(useCase.effectiveness) : undefined,
              inImpact: exportNumber(useCase.inImpact),
              thrImpact: exportNumber(useCase.thrImpact),
              outImpact: exportNumber(useCase.outImpact),
            };
          }),
      );
    },

    // Remember what the user had entered at a load or save, so the page can warn before closing with unsaved changes.
    markAsSaved(domains = SUPPORTED_DOMAINS) {
      for (const domain of domains) this.savedUseCases[domain] = this.userInput(domain);
    },

    // Whether the user changed the use cases since the last load or save (or, before that, added any).
    hasUnsavedChanges() {
      return SUPPORTED_DOMAINS.some((domain) => this.userInput(domain) !== (this.savedUseCases[domain] ?? '[]'));
    },

    // The permanent IN and THR use cases of every domain: the cumulative IN and THROUGH risk, which amplify the business
    // risks. Each has its own internal ID (uid), like every other use case; they are known by their ID (IN or THR).
    initializeDefaultUseCases() {
      if (this.useCases.length === 0) {
        const cumulative = (domain: string, id: 'IN' | 'THR', stages: string): UseCase => ({
          domain,
          level: 1,
          uid: uuidv4(),
          id,
          name: `Cumulative ${stages} risk`,
          description: `Cumulative risk of ${stages} stages and techniques, serving as a risk amplifier for the business risks.`,
          visibility: 0,
          implementation: 0,
          effectiveness: 0,
          weight: 0,
          potential: 100,
          permanent: true,
        });
        this.useCases = SUPPORTED_DOMAINS.flatMap((domain) => [
          cumulative(domain, 'IN', 'IN'),
          cumulative(domain, 'THR', 'THROUGH'),
        ]);
      }
    },
  },
});
