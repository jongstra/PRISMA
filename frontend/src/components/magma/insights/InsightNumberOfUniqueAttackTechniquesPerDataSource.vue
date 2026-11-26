<script setup lang="ts">
import { computed } from 'vue';
import BarChart from '@/components/common/BarChart.vue';
import { COUNT_COLOR } from '@/components/common/barColor';
import { techniquesPerDataSource } from '@/domain/magma/dataSources';
import { magmaStore } from '@/stores/magma';
import { tacticsStore } from '@/stores/tactics';

const store = tacticsStore();
const magma = magmaStore();

const counts = computed(() => techniquesPerDataSource(magma.useCasesOnLevel(3, store.domain)));

// One bar per data source, the 15 with the most different techniques; the longest bar fills the box.
const rows = computed(() =>
  counts.value.slice(0, 15).map(({ dataSource, count }) => ({
    name: dataSource,
    segments: [{ value: count, color: COUNT_COLOR }],
    label: count,
  })),
);
</script>

<template>
  <BarChart
    hint="How many different ATT&CK techniques the L3 use cases of each data source detect, most first."
    :rows="rows"
    :max="counts[0]?.count ?? 0"
    empty="No data sources in the L3 sheet yet."
  >
    <template #title>
      Techniques per Data Source
      <span v-if="counts.length > 15"> (Top 15)</span>
    </template>
  </BarChart>
</template>
