import { describe, it, expect } from 'vitest';
import { h } from 'vue';
import { mount } from '@vue/test-utils';
import { setActivePinia, createPinia } from 'pinia';
import fs from 'node:fs';
import { tacticsStore, type Technique } from '@/stores/tactics';
import TechniqueButton from '../TechniqueButton.vue';

const catalog = JSON.parse(fs.readFileSync('public/tactics_and_techniques_by_domain.json', 'utf8'));

describe('TechniqueButton', () => {
  // Hiding a technique without platforms is how the matrix has always worked; whether it should show is an open question.
  it('shows a technique on a platform that is switched on, and hides one that ATT&CK gives no platforms', () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const tactics = tacticsStore();
    tactics.ics = structuredClone(catalog.ics);
    tactics.setDomain('ics-attack');
    const techniques: Technique[] = tactics.currentDomain!.tactics.flatMap((tactic) => tactic.techniques);
    const withoutPlatforms = techniques.find((technique) => technique.platforms === null)!;
    const onPlatform = techniques.find((technique) => technique.platforms?.includes('None'))!;
    const matrix = mount(
      () => [h(TechniqueButton, { technique: withoutPlatforms }), h(TechniqueButton, { technique: onPlatform })],
      { global: { plugins: [pinia], stubs: { teleport: true } } },
    );
    expect(matrix.findAll('.technique-button .buttontext').map((text) => text.text())).toEqual([onPlatform.name]);
  });
});
