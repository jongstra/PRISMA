<script setup lang="ts">
// The Summary tab of the MaGMa page: how well attacks are detected early (cumulative IN and THROUGH), the risk score
// per business risk (higher is worse), the averages over the business risks, and the counts
// (see domain/magma/summary.ts).
import { computed } from 'vue';
import BarChart from '@/components/common/BarChart.vue';
import ChartCard from '@/components/common/ChartCard.vue';
import { barColor } from '@/components/common/barColor';
import { useCasesPerDataSource } from '@/domain/magma/dataSources';
import { linkedTechniqueCounts } from '@/domain/magma/techniques';
import { average } from '@/domain/magma/calculations';
import { businessRisks, cumulativeUseCases } from '@/domain/magma/summary';
import { magmaStore } from '@/stores/magma';
import { tacticsStore } from '@/stores/tactics';

const store = tacticsStore();
const magma = magmaStore();

const l1UseCases = computed(() => magma.useCasesOnLevel(1, store.domain));
const l3UseCases = computed(() => magma.useCasesOnLevel(3, store.domain));
const cumulative = computed(() => cumulativeUseCases(l1UseCases.value));
const risks = computed(() => businessRisks(l1UseCases.value));

// One decimal everywhere on this tab: enough for an overview, and the averages stay aligned.
const percent = (value: number) => `${value.toFixed(1)}%`;

// One bar per cumulative use case: its weight, from red (0%) to green (100%).
const earlyRows = computed(() =>
  cumulative.value.map((useCase) => {
    const weight = useCase.weight ?? 0;
    return { name: useCase.name, segments: [{ value: weight, color: barColor(weight) }], label: percent(weight) };
  }),
);

// One bar per business risk: its risk, from green (0%) to red (100%), because a high risk is bad.
const riskRows = computed(() =>
  risks.value.map((useCase) => {
    const risk = useCase.risk ?? 0;
    return { name: useCase.name, segments: [{ value: risk, color: barColor(100 - risk) }], label: percent(risk) };
  }),
);

const SCORES = [
  ['visibility', 'Visibility'],
  ['implementation', 'Implementation'],
  ['effectiveness', 'Effectiveness'],
  ['weight', 'Weight'],
  ['potential', 'Potential'],
  ['risk', 'Risk'],
] as const;

// The averages over the business risks only: cumulative IN and THROUGH already count in each risk.
const averages = computed(() =>
  SCORES.map(([field, label]) => {
    const value = average(risks.value.map((useCase) => useCase[field]));
    return { label, value: value === null ? '–' : percent(value) };
  }),
);

const counts = computed(() => [
  { label: 'L1 use cases', value: l1UseCases.value.length },
  { label: 'L2 use cases', value: magma.useCasesOnLevel(2, store.domain).length },
  { label: 'L3 use cases', value: l3UseCases.value.length },
  { label: 'Techniques covered', value: linkedTechniqueCounts(l3UseCases.value).length },
  { label: 'Data sources used', value: useCasesPerDataSource(l3UseCases.value).length },
]);
</script>

<template>
  <div class="magma-summary">
    <BarChart
      hint="The weight of the two cumulative use cases: detecting an attacker getting in (IN) and moving through (THR)."
      :rows="earlyRows"
      :max="100"
    >
      <template #title>Early detection (cumulative weight)</template>
      <template #name="{ index }">
        <span class="use-case-id">{{ cumulative[index]!.id }}</span> {{ cumulative[index]!.name }}
      </template>
      <template #footnote>
        <div class="footnote">Counts in every business risk, by its IN and THR impact.</div>
      </template>
    </BarChart>

    <ChartCard hint="The mean scores of the business risks: the L1 use cases other than IN and THR.">
      <template #title>Business risks: averages</template>
      <dl class="averages">
        <template v-for="score in averages" :key="score.label">
          <dt>{{ score.label }}</dt>
          <dd>{{ score.value }}</dd>
        </template>
      </dl>
      <div class="footnote">
        Over the {{ risks.length }} business risk{{ risks.length === 1 ? '' : 's' }}; IN and THR are left out.
      </div>
    </ChartCard>

    <BarChart
      class="wide"
      hint="Risk = 100% − (IN weight × IN impact + THR weight × THR impact + own weight × OUT impact)."
      :rows="riskRows"
      :max="100"
      empty="No business risks yet. Add one on the L1 tab."
    >
      <template #title>Business risks: risk score, higher is worse (highest first)</template>
      <template #name="{ index }">
        <span class="use-case-id">{{ risks[index]!.id }}</span> {{ risks[index]!.name }}
      </template>
      <template #footnote>
        <div class="footnote">The Risk column of the L1 sheet.</div>
      </template>
    </BarChart>

    <ChartCard
      class="wide"
      hint="The number of use cases per sheet, and the different techniques and data sources in the L3 sheet."
    >
      <template #title>Counts</template>
      <div class="counts">
        <div v-for="count in counts" :key="count.label">
          <div class="count">{{ count.value }}</div>
          {{ count.label }}
        </div>
      </div>
    </ChartCard>
  </div>
</template>

<style scoped>
/* Two columns of cards, 10px apart and 5px below the tabs, together as wide as the menu bars (960px), so they end
   where the Load and Save buttons end. The cards fill their column; the wide cards take both. In a narrower window
   the columns get narrower, and on a phone the cards are below each other (see the end). */
.magma-summary {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 475px));
  gap: 10px;
  margin-top: 5px;
}

.magma-summary > * {
  width: auto;
}

.magma-summary .wide {
  grid-column: 1 / -1;
}

.averages {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 4px 12px;
  margin: 5px 40px;
  font-size: 13px;
}

.averages dd {
  margin: 0;
  font-weight: bold;
  text-align: right;
}

.counts {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  margin: 2px 5px 6px;
  font-size: 13px;
  text-align: center;
}

.count {
  font-size: 20px;
  font-weight: bold;
}

/* Bold needs its own class: main.css sets every element, also <b>, to normal weight. */
.use-case-id {
  font-weight: bold;
}

.footnote {
  margin: auto 8px 2px;
  font-size: 11px;
  color: var(--color-text-muted);
  text-align: center;
}

/* On a phone (below 640px): one column of cards, and the counts three to a row. */
@media (max-width: 640px) {
  .magma-summary {
    grid-template-columns: minmax(0, 1fr);
  }

  .counts {
    grid-template-columns: repeat(3, 1fr);
    row-gap: 8px;
  }
}
</style>
