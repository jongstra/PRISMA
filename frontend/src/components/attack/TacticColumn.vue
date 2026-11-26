<script setup lang="ts">
// One tactic column of the DeTT&CT matrix (see MatrixColumn.vue), with the visibility of the tactic in its chip.
import { computed } from 'vue';
import TechniqueButton from './TechniqueButton.vue';
import MatrixColumn from '../common/MatrixColumn.vue';
import type { Tactic, Technique } from '@/stores/tactics';
import { averageVisibilityPercentage } from '@/domain/attack/visibility';
import { NOT_DETECTABLE_STYLE } from '../common/notDetectableStyle';
import { visibilityColour } from './visibilityColour';
import { tacticVisibilityHint } from './visibilityExplanation';

const props = defineProps<{ tactic: Tactic; techniques: Technique[] }>();

// The visibility of the tactic: the average over its techniques that can be detected via data sources, in a chip in the
// colour of the matrix: white for 0%, striped (n/a) when none of its techniques can be detected.
const chip = computed(() => {
  const percentage = averageVisibilityPercentage(props.tactic.techniques);
  return {
    text: percentage === null ? 'n/a' : `${Math.round(percentage)}%`,
    style: percentage === null ? NOT_DETECTABLE_STYLE : visibilityColour(percentage / 100),
    hint: tacticVisibilityHint(props.tactic.techniques),
  };
});
</script>

<template>
  <MatrixColumn :name="tactic.name" :count="tactic.techniques.length" :chip="chip">
    <div v-for="(technique, index) in techniques" :key="index">
      <TechniqueButton :technique="technique" />
    </div>
  </MatrixColumn>
</template>
