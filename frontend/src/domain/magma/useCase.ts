// A MaGMa use case as PRISMA keeps it: a business risk (level 1), a use case (level 2) or a detection rule (level 3).

// A percentage (0-100) of a use case. What is typed in the sheet stays text (such as '45', or '' for an empty field), and
// a visibility from the DeTT&CT file is stored as text with two decimals ('45.00'); the calculations use Number().
export type Percentage = number | string | null;

export interface UseCase {
  domain: string;
  id: string;
  uid: string;
  name: string;
  description: string;
  level: number;
  parentIds?: Array<string>;
  attackTechniqueId?: string; // 'none' for none
  dataSource?: string; // Self-defined data source by user.
  visibilityFromAttackTechniqueOverride?: boolean; // see visibilityFromTechnique
  visibility?: Percentage;
  implementation?: Percentage;
  effectiveness?: Percentage;
  weight?: number | null;
  potential?: number | null;
  permanent?: boolean;
  inImpact?: Percentage;
  thrImpact?: Percentage;
  outImpact?: Percentage;
  risk?: number;
}

// A use case as it is read from a MaGMa file: each field can be missing or have the wrong type, until the store checks it
// (addExistingUseCase in stores/magma.ts).
export type UseCaseFromFile = Partial<Record<keyof UseCase, unknown>>;

// The result of adding use cases from a file: how many were added, why the others were not, and warnings about the
// added ones (see importSummary in io/magmaFile.ts).
export interface ImportResult {
  imported: number;
  failed: string[];
  warnings: string[];
}

type WithTechnique = { attackTechniqueId: string };

/** Whether a use case has an ATT&CK technique. */
export const hasTechnique = (useCase: UseCase): useCase is UseCase & WithTechnique =>
  !!useCase.attackTechniqueId && useCase.attackTechniqueId !== 'none';

/**
 * Whether the visibility of a use case comes from its ATT&CK technique, as the loaded DeTT&CT file gives it: it has a
 * technique, and Override is off. Otherwise the visibility is the user's own.
 */
export const visibilityFromTechnique = (useCase: UseCase): useCase is UseCase & WithTechnique =>
  hasTechnique(useCase) && !useCase.visibilityFromAttackTechniqueOverride;
