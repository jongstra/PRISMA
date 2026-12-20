// The MaGMa file format: a YAML list of use cases, saved with "Save MaGMa YAML" on the MaGMa page, or made from the MaGMa
// Excel template with tools/convert_magma_excel.py.
import * as yaml from 'yaml';
import type { ImportResult, UseCase, UseCaseFromFile } from '@/domain/magma/useCase';
import { findParentCycles } from '@/domain/magma/validation';
import { DOMAIN_NAMES, SUPPORTED_DOMAINS } from '@/domain/domains';

// A number for the file; values that are not a valid number are left out instead of being saved as NaN.
export const exportNumber = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
};

// Only explicitly filled impacts participate in the warning about their total on reload.
export const exportImpact = (value: unknown) => (value == null || value === '' ? undefined : exportNumber(value));

// Check the YAML read from a MaGMa file: a list of use cases, for at least one supported domain. Throws an error with an
// explanation otherwise, so the file can be refused before anything changes.
export function readMagmaFile(data: unknown): UseCaseFromFile[] {
  const isUseCase = (value: unknown): value is UseCaseFromFile =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  if (!Array.isArray(data) || !data.every(isUseCase)) {
    throw new Error('The file does not contain a list of MaGMa use cases.');
  }
  if (!magmaFileDomains(data).length) {
    throw new Error(`The file contains no use cases for a supported domain (${SUPPORTED_DOMAINS.join(', ')}).`);
  }
  return data;
}

// The supported domains that a file has use cases for, in the usual order. The permanent IN and THR use cases do not
// count: every file saved by PRISMA contains them for all domains.
export function magmaFileDomains(useCases: UseCaseFromFile[]): string[] {
  const domains = new Set(useCases.filter((useCase) => !useCase.permanent).map((useCase) => useCase.domain));
  return SUPPORTED_DOMAINS.filter((domain) => domains.has(domain));
}

// The use cases as a MaGMa file.
export function writeMagmaFile(useCases: UseCase[]): string {
  if (!magmaFileDomains(useCases).length) {
    throw new Error('No use cases to save. Add or load a use case in any domain first.');
  }
  // Pasting, picking a parent or renaming an ID can close a loop through a previously missing parent.
  const cycle = findParentCycles(useCases).entries().next().value;
  if (cycle) {
    const [row, path] = cycle;
    throw new Error(`Fix the parent cycle in ${DOMAIN_NAMES[row.domain]} before saving. ${path.join(' → ')}`);
  }
  const exportedUseCases = useCases.map((useCase) => {
    const baseAttributes = {
      domain: useCase.domain,
      level: useCase.level,
      id: useCase.id,
      name: useCase.name,
      description: useCase.description,
      // A bulk edit can share an array across hundreds of rows. Avoid YAML aliases that exceed the reader's limit.
      parentIds: useCase.parentIds?.slice(),
      permanent: useCase.permanent,
      visibility: exportNumber(useCase.visibility),
      implementation: exportNumber(useCase.implementation),
      effectiveness: exportNumber(useCase.effectiveness),
      weight: exportNumber(useCase.weight),
      impact: exportNumber(useCase.weight),
    };

    // For the non-permanent level 1 use cases with inImpact/thrImpact/outImpact, add these attributes.
    if (useCase.level === 1 && !useCase.permanent) {
      return {
        ...baseAttributes,
        inImpact: exportImpact(useCase.inImpact),
        thrImpact: exportImpact(useCase.thrImpact),
        outImpact: exportImpact(useCase.outImpact),
      };
    }

    // Add the attackTechniqueId visibilityFromAttackTechniqueOverride attributes for all Level 3 use cases.
    if (useCase.level === 3) {
      return {
        ...baseAttributes,
        dataSource: useCase.dataSource,
        attackTechniqueId: useCase.attackTechniqueId,
        visibilityFromAttackTechniqueOverride: useCase.visibilityFromAttackTechniqueOverride,
      };
    }

    // All other use cases
    return baseAttributes;
  });

  // YAML block folding can move line breaks or emit invalid indentation in whitespace-only descriptions.
  return yaml.stringify(exportedUseCases, { blockQuote: false, doubleQuotedAsJSON: true });
}

// The message after loading a MaGMa file: how many use cases were loaded, which ones failed and why, and the warnings.
export function importSummary(result: ImportResult) {
  return {
    ...result,
    text: `Successful imports: ${result.imported}. Failed imports: ${result.failed.length}.${result.imported === 0 ? ' Nothing was changed.' : ''}`,
    problems: result.failed.length > 0 || result.warnings.length > 0,
  };
}
