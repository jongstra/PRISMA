# DeTT&CT page components

Components of the DeTT&CT page: the ATT&CK matrix with visibility, and its filters.

| Name | Description |
|---|---|
| [`__tests__/`](__tests__/) | Tests for the texts of the controls and which techniques the minimum total occurrence shows, the start positions of the sliders, the visibility colours and their explanation, and the technique button (a technique without platforms) |
| [`controlValues.ts`](controlValues.ts) | The texts of the controls: the slider values and what the platforms filter lets through; and which techniques the minimum total occurrence shows |
| [`FileUploadButtonYaml.vue`](FileUploadButtonYaml.vue) | Loads a DeTT&CT data source file |
| [`SearchBar.vue`](SearchBar.vue) | Searches techniques by name or ID |
| [`TacticColumn.vue`](TacticColumn.vue) | One tactic column of the matrix (see `common/MatrixColumn.vue`), with the tactic's visibility in its chip |
| [`TechniqueAttributeFilter.vue`](TechniqueAttributeFilter.vue) | Filters techniques by platform |
| [`TechniqueButton.vue`](TechniqueButton.vue) | One technique in the matrix, with its tooltip (its look: `common/techniqueButton.css`) |
| [`TechniqueTotalOccurrenceFilterBinned.vue`](TechniqueTotalOccurrenceFilterBinned.vue) | Filters techniques by how often they are used |
| [`TechniqueVisibilityPercentageFilter.vue`](TechniqueVisibilityPercentageFilter.vue) | Filters techniques by visibility percentage |
| [`visibilityExplanation.ts`](visibilityExplanation.ts) | How a visibility percentage comes about, for the hints of a technique's tooltip and of a tactic's visibility chip |
| [`visibilityColour.ts`](visibilityColour.ts) | The purple of a visibility percentage, for the matrix buttons and their tooltip |
| [`VisibilityLegend.vue`](VisibilityLegend.vue) | Colour legend for visibility |
