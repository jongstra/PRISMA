<script setup lang="ts">
// One tactic column of the MaGMa heatmap (see MatrixColumn.vue), with the score of the tactic in its chip.
import { computed } from 'vue';
import HeatmapButton from './HeatmapButton.vue';
import MatrixColumn from '@/components/common/MatrixColumn.vue';
import { tacticsStore, type Tactic, type Technique } from '@/stores/tactics';
import { magmaStore } from '@/stores/magma';
import { tacticScore } from '@/domain/magma/heatmap';
import { isDetectable } from '@/domain/attack/visibility';
import { NOT_DETECTABLE_STYLE } from '@/components/common/notDetectableStyle';
import { heatmapFill } from './heatmapFill';
import { scoreName } from './scoreName';
import { tacticScoreHint } from './tacticScoreHint';

const props = defineProps<{ tactic: Tactic; techniques: Technique[] }>();

const store = tacticsStore();
const magma = magmaStore();

// The score of the tactic in a chip in the colour of the heatmap: the average over all its techniques, those without
// use cases as 0% (domain/magma/heatmap.ts), whatever the filters show, like the number of techniques. No chip while no
// score is ticked; its hint also gives the average over the techniques with use cases (tacticScoreHint.ts).
const metrics = computed(() => ({
  visibility: magma.heatmapVisibility,
  implementation: magma.heatmapImplementation,
  effectiveness: magma.heatmapEffectiveness,
}));
const score = computed(() =>
  tacticScore(
    props.tactic.techniques.map((technique) => ({
      useCases: magma.l3UseCasesForTechnique(technique.external_id, store.domain),
      detectable: isDetectable(technique),
    })),
    metrics.value,
  ),
);
// The name of the score in the hint, written out: 'weight' for all three, otherwise 'implementation × effectiveness'.
const writtenOutName = computed(() => {
  const name = scoreName(metrics.value);
  return name.short === 'weight' ? name.short : name.long;
});
const chip = computed(() => {
  const current = score.value;
  if (!current) {
    return null;
  }
  return {
    text: current.value === null ? 'n/a' : `${Math.round(current.value)}%`,
    style: current.value === null ? NOT_DETECTABLE_STYLE : heatmapFill(current.value),
    hint: tacticScoreHint(current, writtenOutName.value, props.tactic.techniques.length - current.techniques),
  };
});
</script>

<template>
  <MatrixColumn :name="tactic.name" :count="tactic.techniques.length" :chip="chip">
    <div v-for="technique in techniques" :key="technique.external_id">
      <HeatmapButton :technique="technique" />
    </div>
  </MatrixColumn>
</template>
