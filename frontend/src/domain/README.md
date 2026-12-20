# Domain logic

Calculations and checks without user interface, so they can be tested on their own (see the `__tests__` folders).

| Name | Description |
|---|---|
| [`__tests__/`](__tests__/) | Tests for the domain list |
| [`attack/`](attack/) | Reading DeTT&CT files (`dettect.ts`), links to the ATT&CK website (`links.ts`) and visibility per technique (`visibility.ts`) |
| [`magma/`](magma/) | MaGMa scores and risk (`calculations.ts`), means and counts per data source (`dataSources.ts`), heatmap values (`heatmap.ts`), parent links and child counts (`hierarchy.ts`), file validation and warnings (`import.ts`), lettered IDs for a selection (`letteredIds.ts`), Summary tab numbers (`summary.ts`), rules per technique (`techniques.ts`), the use case, its typed percentages and whether its visibility comes from its technique (`useCase.ts`), import checks and defaults (`validation.ts`) |
| [`domains.ts`](domains.ts) | The supported ATT&CK domains and their names in the app (Enterprise, Mobile, ICS) |
