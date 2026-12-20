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
import { indexChildren } from '@/domain/magma/hierarchy';
import {
  visibilityFromTechnique,
  type TypedPercentage,
  type UseCase,
  type UseCaseFromFile,
} from '@/domain/magma/useCase';
import { prepareImport } from '@/domain/magma/import';
import { exportImpact, exportNumber, magmaFileDomains } from '@/io/magmaFile';
import { SUPPORTED_DOMAINS } from '@/domain/domains';
import type { MagmaTab, SheetLevel, SheetSort } from './magmaTabs';

// The fields that can be changed in the sheets.
type UpdatedFields = Partial<
  Pick<
    UseCase,
    | 'name'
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
    savedUseCases: {} as Record<string, string>, // last loaded or confirmed input per domain
    pendingDownload: {} as Record<string, string>, // changes in the latest requested download
    sheetSorts: {} as Partial<Record<SheetLevel, SheetSort | null>>, // the column each sheet is sorted by
    batching: false,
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
      const byUid = new Map(state.useCases.map((row) => [row.uid, row]));
      return (uid: string) => byUid.get(uid);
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
    getChildUseCases: (state) => indexChildren(state.useCases),
    getGrandChildUseCases() {
      return (useCase: UseCase) => {
        // A rule with two parents under the same use case is listed once.
        const grandChildUseCases = this.getChildUseCases(useCase).flatMap(this.getChildUseCases);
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
    addNewUseCase(level: number, domain: string, incomingIds: ReadonlySet<string> = new Set()) {
      const reserved = this.reservedIds(domain);
      const prefix = `L${level}-`;
      let next = 1;
      for (const id of reserved) {
        if (!id.startsWith(prefix)) continue;
        const suffix = Number(id.slice(prefix.length));
        if (Number.isSafeInteger(suffix) && suffix < Number.MAX_SAFE_INTEGER) next = Math.max(next, suffix + 1);
      }
      if (reserved.has(prefix + next) || incomingIds.has(prefix + next)) {
        next = 1;
        while (reserved.has(prefix + next) || incomingIds.has(prefix + next)) next++;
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
      if (!this.batching) this.recalculateAll();
    },

    // Removes the use cases, and recalculates the values that depended on them once, also for a whole sheet. Their
    // child use cases are kept and lose their parent; the sheet says which (see useSheetDelete.ts).
    removeUseCasesByUid(uids: string[]) {
      const deleted = new Set(uids);
      const removed = new Set<string>();
      for (const uid of uids) {
        const row = this.getUseCaseByUid(uid);
        if (!row) throw new Error(`No use case with uid "${uid}" exists.`);
        removed.add(`${row.domain}|${row.id}`);
      }
      this.useCases = this.useCases.filter((row) => !deleted.has(row.uid));
      for (const row of this.useCases) {
        if (!row.parentIds) continue;
        const kept = row.parentIds.filter((id) => !removed.has(`${row.domain}|${id}`));
        if (kept.length === row.parentIds.length) continue;
        if (kept.length) row.parentIds = kept;
        else delete row.parentIds;
      }
      if (!this.batching) this.recalculateAll();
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

    renameUseCase(uid: string, id: string): string | null {
      return this.renameUseCases([{ uid, id }]);
    },

    // Renames several use cases in one go, such as a selection that gets lettered IDs (THR-1-E, THR-1-F …): a new ID may
    // be the old ID of another one of them. Their children move along. Returns why it is refused (then nothing is
    // renamed), or null.
    renameUseCases(renames: { uid: string; id: string }[], draft?: 'commitDraft' | 'undoDraft'): string | null {
      if (!renames.length) return null;
      const uids = renames.map((rename) => rename.uid);
      // Match old IDs per domain, including references on the wrong level. Swaps must happen simultaneously.
      const replacements = new Map<string, string>();
      const taken = new Set<string>();
      for (const { uid, id } of renames) {
        const problem = this.renameProblem(uid, id, uids);
        if (problem) return problem;
        const row = this.getUseCaseByUid(uid)!;
        const target = `${row.domain}|${id.trim()}`;
        if (taken.has(target)) {
          return `A use case with ID "${id.trim()}" already exists in this domain. Choose another ID.`;
        }
        taken.add(target);
        replacements.set(`${row.domain}|${row.id}`, id.trim());
      }
      // A lettered preview can already match every ID. Preserve both history stacks.
      if (renames.every(({ uid, id }) => this.getUseCaseByUid(uid)!.id === id.trim())) return null;
      const description =
        renames.length > 1 ? `ID of ${renames.length} use cases` : `ID of ${this.getUseCaseByUid(uids[0]!)!.id}`;
      if (draft === 'commitDraft') this.recordStep(description);
      // A valid draft undone before blur needs a Redo snapshot without changing the live rows.
      const place = { tab: this.activeTab, domain: tacticsStore().domain };
      const rows: UseCase[] = draft === 'undoDraft' ? JSON.parse(this.snapshot(place.domain)) : this.useCases;
      for (const row of rows) {
        const renamed = (id: string) => replacements.get(`${row.domain}|${id}`) ?? id;
        row.id = renamed(row.id);
        if (row.parentIds?.some((id) => renamed(id) !== id)) {
          row.parentIds = [...new Set(row.parentIds.map(renamed))];
        }
      }
      if (draft === 'undoDraft') {
        this.history = { ...this.history, group: null, redo: [{ place, description, state: JSON.stringify(rows) }] };
      } else if (!this.batching) this.recalculateAll();
      return null;
    },

    // Apply edits together and recalculate once at the end.
    batchEdit(edit: () => void) {
      if (this.batching) return edit();
      this.batching = true;
      try {
        edit();
      } finally {
        this.batching = false;
        this.recalculateAll();
      }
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
        if (!this.batching) this.recalculateAll();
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
      return { domains, rows: [...defaults, ...added], result };
    },

    loadUseCases({ domains, rows }: { domains: string[]; rows: UseCase[] }) {
      if (!domains.length) return;
      // DeTT&CT can finish loading while the replacement dialog is open.
      rows.forEach(takeTechniqueVisibility);
      recalculateUseCases(rows);
      this.useCases = [...this.useCases.filter((row) => !domains.includes(row.domain)), ...rows];
      for (const domain of domains) {
        this.savedUseCases[domain] = this.userInput(domain);
        delete this.pendingDownload[domain];
      }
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

    // Clipboard operations may be refused or leave every value unchanged. Only a real edit consumes Redo.
    clipboardEdit(description: string, edit: () => void) {
      const place = { tab: this.activeTab, domain: tacticsStore().domain };
      const state = this.snapshot(place.domain);
      this.batchEdit(edit);
      if (state === this.snapshot(place.domain)) return false;
      this.history = recordStep(this.history, { state, description, place });
      return true;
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
              inImpact: exportImpact(useCase.inImpact),
              thrImpact: exportImpact(useCase.thrImpact),
              outImpact: exportImpact(useCase.outImpact),
            };
          }),
      );
    },

    // A browser can cancel a download silently. Confirmation applies to the exported inputs,
    // even if the user has since edited the sheet or loaded a different domain.
    rememberDownload() {
      const pending: Record<string, string> = {};
      for (const domain of SUPPORTED_DOMAINS) {
        const input = this.userInput(domain);
        if (input !== (this.savedUseCases[domain] ?? '[]')) pending[domain] = input;
      }
      this.pendingDownload = pending;
    },

    confirmDownload() {
      Object.assign(this.savedUseCases, this.pendingDownload);
      this.pendingDownload = {};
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
