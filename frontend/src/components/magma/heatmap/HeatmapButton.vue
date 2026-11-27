<script setup lang="ts">
import { tacticsStore, type Technique } from '@/stores/tactics';
import { magmaStore } from '@/stores/magma';
import { ref, computed } from 'vue';
import { ancestorCounts, heatmapValue } from '@/domain/magma/heatmap';
import { isDetectable } from '@/domain/attack/visibility';
import { NOT_DETECTABLE_STYLE } from '@/components/common/notDetectableStyle';
import { heatmapFill } from './heatmapFill';
import TechniqueTag from '@/components/common/TechniqueTag.vue';
import { hoverTag } from '@/components/common/useTagHover';
import TechniqueTooltip from '@/components/common/TechniqueTooltip.vue';
import { useTechniqueTooltip } from '@/components/common/useTechniqueTooltip';
import { plural } from '@/components/common/plural';
import { matchesSearch } from '@/components/common/techniqueSearch';

const store = tacticsStore();
const props = defineProps<{ technique: Technique }>();
const magma = magmaStore();

// The heatmap only shows technique buttons once the catalog is loaded, so the domain exists here.
const domain = store.currentDomain!;

const buttonRef = ref<HTMLElement | null>(null);
const { open: tooltipOpen, pinned, show: showTooltip, hide: hideTooltip, togglePin, unpin } = useTechniqueTooltip();

// The L3 use cases in the current domain that detect this technique or one of its sub-techniques.
const relatedUseCases = computed(() => magma.l3UseCasesForTechnique(props.technique.external_id, store.domain));

// The heatmap value (0-100) for the metrics selected with the checkboxes, or null when there is nothing to show.
const value = computed(() =>
  heatmapValue(relatedUseCases.value, {
    visibility: magma.heatmapVisibility,
    implementation: magma.heatmapImplementation,
    effectiveness: magma.heatmapEffectiveness,
  }),
);

// Techniques without use cases that ATT&CK lists no data components for are striped, as in the DeTT&CT matrix: a known
// blind spot. Techniques with use cases are coloured by their heatmap value (and marked with a thicker border).
function getButtonStyle() {
  if (relatedUseCases.value.length === 0 && !isDetectable(props.technique)) {
    return NOT_DETECTABLE_STYLE;
  }
  return value.value === null ? {} : heatmapFill(value.value);
}

// The numbers in the tooltip: the heatmap value of each score and of all three together (the weight), and how many use
// cases at each level are related to the technique.
const scores = computed(() => {
  const percentage = (visibility: boolean, implementation: boolean, effectiveness: boolean) =>
    `${(heatmapValue(relatedUseCases.value, { visibility, implementation, effectiveness }) ?? 0).toFixed(0)}%`;
  return [
    ['Weight', percentage(true, true, true)],
    ['Visibility', percentage(true, false, false)],
    ['Implementation', percentage(false, true, false)],
    ['Effectiveness', percentage(false, false, true)],
  ];
});
const useCaseCounts = computed(() => {
  const useCases = relatedUseCases.value;
  const onSubTechniques = useCases.filter(
    (useCase) => useCase.attackTechniqueId !== props.technique.external_id,
  ).length;
  return { l3: useCases.length, onSubTechniques, ...ancestorCounts(useCases, magma.useCases) };
});

// The groups in the tooltip, as in the DeTT&CT matrix: hovering one rings its techniques, and a click selects it in the
// heatmap's own selection (the one of its Search groups box).
const isGroupSelected = (name: string) => !!domain.groups.find((group) => group.name === name)?.selectedInMagmaHeatmap;
const toggleGroupSelected = (name: string) => {
  const group = domain.groups.find((candidate) => candidate.name === name);
  if (group) {
    group.selectedInMagmaHeatmap = !group.selectedInMagmaHeatmap;
  }
};

// Whether the filters of the heatmap show the technique: the minimum score (a technique without use cases counts as 0),
// the search field, the selected groups while the switch of the Search groups box is on, and the switch "with use case"
// in the Techniques box, which hides the techniques without L3 use cases (and keeps those with use cases at 0%, which
// the minimum score would hide).
const showButton = computed(() => {
  const { technique } = props;
  const ofSelectedGroups =
    !domain.only_show_selected_groups_magma_heatmap ||
    store.selectedGroupsTechniquesSetMagmaHeatmap.has(technique.name);
  const withUseCase = !magma.heatmapOnlyWithUseCases || relatedUseCases.value.length > 0;
  return (
    (value.value ?? 0) >= magma.heatmapFilterValue &&
    matchesSearch(technique, magma.heatmapSearchQuery) &&
    ofSelectedGroups &&
    withUseCase
  );
});
</script>

<template>
  <button
    v-if="showButton"
    ref="buttonRef"
    class="technique-button"
    :style="getButtonStyle()"
    @click="togglePin"
    @mouseenter="showTooltip"
    @mouseleave="hideTooltip"
    :class="{
      pinned,
      'occurs-in-selected-groups': store.selectedGroupsTechniquesSetMagmaHeatmap.has(technique.name),
      'occurs-in-hovered-groups': store.hoveredGroupsTechniquesSet.has(technique.name),
      'has-use-cases': relatedUseCases.length > 0,
    }"
  >
    <span class="buttontext">{{ technique.name }}</span>
  </button>

  <!-- The tooltip, shown next to the button -->
  <TechniqueTooltip
    v-if="tooltipOpen"
    :anchor="buttonRef"
    :pinned="pinned"
    :name="technique.name"
    :external-id="technique.external_id"
    @unpin="unpin"
  >
    <div class="tt-section">
      <div v-for="[label, score] in scores" :key="label" class="tt-row">
        <span>{{ label }}</span>
        <span class="tt-number">{{ score }}</span>
      </div>
      <div v-if="!isDetectable(technique)" class="tt-note">
        Not detectable via data sources: ATT&CK lists no data components for this technique.
      </div>
    </div>

    <div class="tt-section">
      <div class="tt-label">Related use cases</div>
      {{ useCaseCounts.l3 }} L3 · {{ useCaseCounts.l2 }} L2 · {{ useCaseCounts.l1 }} L1
      <div v-if="useCaseCounts.onSubTechniques > 0" class="tt-note">
        {{ plural(useCaseCounts.onSubTechniques, 'L3 use case is', 'L3 use cases are') }} on sub-techniques.
      </div>
    </div>

    <div class="tt-section">
      <div class="tt-label">Used by</div>
      {{ plural(technique.occurrence_groups, 'group', 'groups') }} · {{ technique.occurrence_software }} software ·
      {{ technique.occurrence_total }} in total
    </div>

    <div class="tt-section">
      <div class="tt-label">Groups ({{ technique.groups.length }})</div>
      <div v-if="technique.groups.length" class="tt-tags">
        <TechniqueTag
          v-for="group in technique.groups"
          :key="group"
          :name="group"
          kind="group"
          :selected="isGroupSelected(group)"
          @mouseover="hoverTag(domain.groups, group)"
          @click="toggleGroupSelected(group)"
        />
      </div>
      <span v-else class="tt-none">None</span>
    </div>
  </TechniqueTooltip>
</template>

<style scoped src="../../common/techniqueButton.css"></style>

<style scoped>
/* In the heatmap, a technique is centred in its column (in the DeTT&CT matrix it stays at the left). */
.technique-button {
  margin-inline: auto;
}
</style>
