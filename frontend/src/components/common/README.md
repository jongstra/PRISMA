# Shared components

Components and helpers that several pages use.

| Name | Description |
|---|---|
| [`__tests__/`](__tests__/) | Tests for the bar chart, its legend and hint text, the bar colour, the bar width, the clear question, the scale legend, the technique tag and tooltip, the hint, the short message, the page's scroll bar, the selection tool and its list, the count with its noun, the technique search, the hovered tags, the technique tooltip, and filling the window |
| [`BarChart.vue`](BarChart.vue) | Horizontal bar chart in a chart card (name and value on one line, the bar on a grey track below), used by all charts on the Insights page and the MaGMa Insights and Summary tabs; says why it is empty when it has no rows |
| [`barColor.ts`](barColor.ts) | The chart colours: a scale from red (0%) to green (100%), a colour per MaGMa score, for counts, and for the parts of technique and occurrence bars (with their legends) |
| [`barWidth.ts`](barWidth.ts) | Width of a bar as a share of its grey track |
| [`ChartCard.vue`](ChartCard.vue) | The frame of a chart or summary card, with a grey title strip like the control boxes; three cards are as wide as the menu bars |
| [`ChartLegend.vue`](ChartLegend.vue) | The key of a chart with bars in several parts: a swatch and label per part, at the bottom of the card |
| [`CheckboxDropdown.vue`](CheckboxDropdown.vue) | A button that says what a filter lets through, with a list of checkboxes (the platforms and the heatmap score) |
| [`clearConfirmation.ts`](clearConfirmation.ts) | The question before all selected groups or components are cleared, such as 'Clear all 4 groups?' |
| [`ControlBox.vue`](ControlBox.vue) | A box in a control panel: a label, optionally a value, and the control |
| [`ControlPanel.vue`](ControlPanel.vue) | The grey frame with the control boxes, on the DeTT&CT page and the MaGMa heatmap |
| [`hint.ts`](hint.ts) | `v-hint`: a short explanation that appears shortly after the mouse comes on an element, such as a column header |
| [`MatrixColumn.vue`](MatrixColumn.vue) | A tactic column of the DeTT&CT matrix and the MaGMa heatmap: the name, number of techniques and chip, frozen at the top, and its techniques below |
| [`notDetectableStyle.ts`](notDetectableStyle.ts) | Striped style for techniques without data components, in the matrix and its legend |
| [`notify.ts`](notify.ts) | A short message at the top right for an action that went well, such as loading a file, or that can be undone, with an Undo button |
| [`PageScrollbar.vue`](PageScrollbar.vue) | The page's scroll bar: a thin translucent bar over the right edge, instead of the browser's |
| [`plural.ts`](plural.ts) | A count with its noun, such as "1 group" or "3 groups", for the tooltips and hints |
| [`ScaleLegend.vue`](ScaleLegend.vue) | The legend of the DeTT&CT matrix and the MaGMa heatmap: n/a, then a bar from 0 to 100 with the numbers on the borders between the colours |
| [`scaleTicks.ts`](scaleTicks.ts) | The numbers and hints of a scale legend |
| [`scrollbarGeometry.ts`](scrollbarGeometry.ts) | The size and position of the page's scroll bar, and how far dragging it scrolls |
| [`ScrollThumbs.vue`](ScrollThumbs.vue) | The thin scroll bars of a scroll area that fills the window, at its right edge and its bottom |
| [`selectionSearch.ts`](selectionSearch.ts) | Which items the list of a selection tool suggests: all that are not selected yet, narrowed by the typed text |
| [`SelectionTool.vue`](SelectionTool.vue) | Selects groups or data components, on the DeTT&CT page and the MaGMa heatmap |
| [`splitHint.ts`](splitHint.ts) | The pink hint on a chart row with a bar in several parts, such as "77 techniques + 220 sub-techniques" |
| [`techniqueButton.css`](techniqueButton.css) | The look of a technique in the DeTT&CT matrix and the MaGMa heatmap (the class `technique-button`), with its states: under the mouse, pinned, use cases, groups and data components |
| [`techniqueSearch.ts`](techniqueSearch.ts) | Which techniques the search field of the DeTT&CT matrix and the MaGMa heatmap finds: by name or ID |
| [`TechniqueTag.vue`](TechniqueTag.vue) | A group or data component in a technique's tooltip: white, red or green with a check mark when selected, a purple dot when in use |
| [`TechniqueTooltip.vue`](TechniqueTooltip.vue) | The tooltip of a technique in the DeTT&CT matrix and the MaGMa heatmap: a light card with the name and ID in an indigo title strip |
| [`tooltipPlacement.ts`](tooltipPlacement.ts) | Where a technique's tooltip goes: next to its button, inside the window |
| [`useScrollArea.ts`](useScrollArea.ts) | A scroll area that fills the window below the controls (the matrix, the heatmap and the MaGMa sheets): the page stops scrolling, the wheel and keys scroll the area |
| [`useTagHover.ts`](useTagHover.ts) | Hovering a group or component in a pinned tooltip rings the other techniques it uses, until the mouse moves off it |
| [`useTechniqueTooltip.ts`](useTechniqueTooltip.ts) | When a technique's tooltip is shown: on hover, or pinned by a click |
| [`windowFill.ts`](windowFill.ts) | When a scroll area fills the window (940 × 700 or more), how high it is, and how far the wheel and keys scroll it |
