<script setup lang="ts">
import { computed, ref } from 'vue';
import { tacticsStore, type Technique } from '@/stores/tactics';
import { hasDataComponents, isDetectable } from '@/domain/attack/visibility';
import { NOT_DETECTABLE_STYLE, NOT_DETECTABLE_TEXT } from '../common/notDetectableStyle';
import TechniqueTag from '../common/TechniqueTag.vue';
import { hoverTag } from '../common/useTagHover';
import { vHint } from '../common/hint';
import TechniqueTooltip from '../common/TechniqueTooltip.vue';
import { visibilityColour } from './visibilityColour';
import {
  ownVisibilityExplanation,
  ownVisibilityRatio,
  techniqueVisibilityExplanation,
  type ScoreOf,
} from './visibilityExplanation';
import { useTechniqueTooltip } from '../common/useTechniqueTooltip';
import { plural } from '../common/plural';
import { matchesSearch } from '../common/techniqueSearch';
import { usedOftenEnough } from './controlValues';

const store = tacticsStore();
const props = defineProps<{ technique: Technique }>();

// The matrix only shows technique buttons once the catalog is loaded, so the domain exists here.
const domain = store.currentDomain!;

const buttonRef = ref<HTMLElement | null>(null);
const { open: tooltipOpen, pinned, show: showTooltip, hide: hideTooltip, togglePin, unpin } = useTechniqueTooltip();

const toggleGroupSelected = (groupName: string) => {
  domain.groups.forEach((group) => {
    if (group.name === groupName) {
      group.selected = !group.selected;
    }
  });
};

const toggleComponentSelected = (componentName: string) => {
  domain.data_components.forEach((component) => {
    if (component.name === componentName) {
      component.selected = !component.selected;
    }
  });
};

// A visibility percentage for the tooltip, in the colour of the matrix; 'n/a' (striped) when ATT&CK lists no data
// components for the (sub-)technique.
function visibilityChip(ratio: number, detectable: boolean) {
  if (!detectable) {
    return { text: 'n/a', style: NOT_DETECTABLE_STYLE };
  }
  return { text: `${(ratio * 100).toFixed(0)}%`, style: visibilityColour(ratio) };
}

// How each visibility percentage in the tooltip comes about, in the pink hint on its chip (once the tooltip is pinned):
// from the device completeness (0-5) of the data components in use, as loaded from the DeTT&CT file.
const scoreOf: ScoreOf = (name) => {
  const component = domain.data_components.find((c) => c.name === name);
  return component?.visibility ? (component.quality.device_completeness ?? 0) : null;
};

const isGroupSelected = (name: string) => !!domain.groups.find((group) => group.name === name)?.selected;
const isComponentSelected = (name: string) => !!domain.data_components.find((c) => c.name === name)?.selected;
const isComponentInUse = (name: string) => !!domain.data_components.find((c) => c.name === name)?.visibility;

function getButtonStyles(visibility_ratio: number, detectable = true) {
  return detectable ? visibilityColour(visibility_ratio) : NOT_DETECTABLE_STYLE;
}

// Whether the filters of the DeTT&CT page show the technique: the platforms, the search field, the visibility range, the
// minimum total occurrence, and, while the switch of the Groups or Data components box is on, the selected groups or data
// components.
const showButton = computed(() => {
  const { technique } = props;
  const platforms = technique.platforms ?? []; // a technique without platforms is not on a platform that is switched on
  const onPlatform = platforms.some((platform) => store.activeAttributes('platforms').includes(platform));
  const visibilityInRange =
    technique.visibility_ratio >= store.minVisibilityRatio && technique.visibility_ratio <= store.maxVisibilityRatio;
  const ofSelectedGroups = !domain.only_show_selected_groups || store.selectedGroupsTechniquesSet.has(technique.name);
  const ofSelectedComponents =
    !domain.only_show_selected_components || store.selectedComponentsTechniquesSet.has(technique.name);
  return (
    onPlatform &&
    matchesSearch(technique, store.searchQuery) &&
    visibilityInRange &&
    usedOftenEnough(technique.occurrence_total_order_normalized, store.minTotalOccurrencesBinned) &&
    ofSelectedGroups &&
    ofSelectedComponents
  );
});
</script>

<template>
  <button
    v-if="showButton"
    ref="buttonRef"
    class="technique-button"
    :style="getButtonStyles(technique.visibility_ratio, isDetectable(technique))"
    @click="togglePin"
    @mouseenter="showTooltip"
    @mouseleave="hideTooltip"
    :class="{
      pinned,
      'occurs-in-hovered-groups': store.hoveredGroupsTechniquesSet.has(technique.name),
      'occurs-in-selected-groups': store.selectedGroupsTechniquesSet.has(technique.name),
      'occurs-in-hovered-components': store.hoveredComponentsTechniquesSet.has(technique.name),
      'occurs-in-selected-components': store.selectedComponentsTechniquesSet.has(technique.name),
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
      <div class="tt-row">
        <span class="tt-strong">Visibility</span>
        <span
          class="tt-chip"
          v-hint="isDetectable(technique) ? techniqueVisibilityExplanation(technique, scoreOf) : NOT_DETECTABLE_TEXT"
          :style="visibilityChip(technique.visibility_ratio, isDetectable(technique)).style"
          >{{ visibilityChip(technique.visibility_ratio, isDetectable(technique)).text }}</span
        >
      </div>
      <div v-if="!isDetectable(technique)" class="tt-note">{{ NOT_DETECTABLE_TEXT }}</div>
    </div>

    <div class="tt-section">
      <!-- With sub-techniques: the parts of the visibility above, the technique's own value first. -->
      <div class="tt-label">
        <template v-if="technique.sub_techniques?.length"
          >The technique and its
          {{ plural(technique.sub_techniques.length, 'sub-technique', 'sub-techniques') }}</template
        >
        <template v-else>Sub-techniques</template>
      </div>
      <div v-if="technique.sub_techniques?.length" class="tt-row">
        <span class="tt-itself">The technique itself</span>
        <span
          class="tt-chip"
          v-hint="
            hasDataComponents(technique)
              ? ownVisibilityExplanation(technique, scoreOf)
              : 'n/a: ATT&CK lists no data components for the technique itself, so it is left out of the average.'
          "
          :style="visibilityChip(ownVisibilityRatio(technique, scoreOf), hasDataComponents(technique)).style"
          >{{ visibilityChip(ownVisibilityRatio(technique, scoreOf), hasDataComponents(technique)).text }}</span
        >
      </div>
      <div v-for="sub in technique.sub_techniques" :key="sub.external_id" class="tt-row">
        <a
          :href="`https://attack.mitre.org/techniques/${sub.external_id.replace('.', '/')}/`"
          target="_blank"
          rel="noopener"
          >{{ sub.name }}</a
        >
        <span
          class="tt-chip"
          v-hint="hasDataComponents(sub) ? ownVisibilityExplanation(sub, scoreOf) : NOT_DETECTABLE_TEXT"
          :style="visibilityChip(sub.visibility_ratio ?? 0, hasDataComponents(sub)).style"
          >{{ visibilityChip(sub.visibility_ratio ?? 0, hasDataComponents(sub)).text }}</span
        >
      </div>
      <span v-if="!technique.sub_techniques?.length" class="tt-none">None</span>
    </div>

    <!-- The data components first: they explain the visibility. Hovering one highlights its techniques; a click selects it. -->
    <div class="tt-section">
      <div class="tt-label">Data components ({{ technique.data_components.length }})</div>
      <div v-if="technique.data_components.length" class="tt-tags">
        <TechniqueTag
          v-for="component in technique.data_components"
          :key="component"
          :name="component"
          kind="component"
          :selected="isComponentSelected(component)"
          :in-use="isComponentInUse(component)"
          @mouseover="hoverTag(domain.data_components, component)"
          @click="toggleComponentSelected(component)"
        />
      </div>
      <span v-else class="tt-none">None</span>
    </div>

    <div class="tt-section">
      <div class="tt-label">Used by</div>
      {{ plural(technique.occurrence_groups, 'group', 'groups') }} · {{ technique.occurrence_software }} software ·
      {{ technique.occurrence_total }} in total
    </div>

    <!-- Hovering a group highlights its techniques; a click selects it. -->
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

<style scoped src="../common/techniqueButton.css"></style>
