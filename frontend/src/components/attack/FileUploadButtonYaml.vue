<script setup lang="ts">
import { ref } from 'vue';
import { magmaStore } from '@/stores/magma';
import { tacticsStore } from '@/stores/tactics';
import Swal from 'sweetalert2';
import { isYamlFile, readYamlFile } from '@/io/readYamlFile';
import { notifySuccess } from '@/components/common/notify';
import { domainNames } from '@/domain/domains';

const input = ref<HTMLInputElement>();
const magma = magmaStore();
const store = tacticsStore();

// Load a DeTT&CT data source administration file. A short message confirms it; when the file has a problem, a dialog
// explains it and nothing changes (the previously loaded visibility stays). Data sources that ATT&CK does not know are
// ignored, with a warning.
const uploadFile = async () => {
  const file = input.value?.files?.[0];
  if (input.value) {
    input.value.value = ''; // Reset the input, so selecting the same file again is registered as a change.
  }
  if (!file || store.loadingYaml) {
    return;
  }

  if (!isYamlFile(file)) {
    Swal.fire({
      icon: 'error',
      title: 'Invalid file type',
      text: 'Please select a valid DeTT&CT YAML file.',
    });
    return;
  }

  store.loadingYaml = true;
  try {
    const previousDomain = store.domain;
    const { domain, unknownDataSources, dataSources } = store.processDettectYaml(await readYamlFile(file), file.name);
    if (input.value && store.domain === previousDomain) store.setDomain(domain);
    // The user may already be back in MaGMa when the file finishes reading.
    magma.refreshTechniqueVisibilities();
    if (unknownDataSources.length === 0) {
      const count = dataSources === 1 ? '1 data source' : `${dataSources} data sources`;
      notifySuccess(`DeTT&CT file loaded: ${count} for ${domainNames([domain])}`);
    } else {
      Swal.fire({
        icon: 'warning',
        titleText: 'DeTT&CT file loaded, with unknown data sources',
        text: `These data sources are not data components in MITRE ATT&CK v${store.attackVersion}, so they were ignored: ${unknownDataSources.join(', ')}.`,
      });
    }
  } catch (error) {
    Swal.fire({
      icon: 'error',
      titleText: 'The DeTT&CT file was not loaded',
      text: `${(error as Error).message} Nothing was changed.`,
    });
  } finally {
    store.loadingYaml = false;
  }
};

// Add event listener to call uploadFile when file is selected
const onFileChange = () => {
  if (input.value?.files?.length) {
    uploadFile();
  }
};
</script>

<template>
  <div>
    <input
      ref="input"
      id="fileInput"
      :disabled="store.loadingYaml"
      type="file"
      @change="onFileChange"
      style="display: none"
    />
    <!-- A real button, so Tab and Enter reach it; it opens the hidden file field. -->
    <button
      type="button"
      class="file-button"
      :disabled="store.loadingYaml"
      :class="{ loading: store.loadingYaml }"
      @click="input?.click()"
    >
      {{ store.loadingYaml ? 'Loading file...' : 'Load DeTT&CT YAML' }}
    </button>
  </div>
</template>

<style scoped>
.file-button {
  display: flex;
  width: 100%;
  font-family: inherit;
  justify-content: center;
  align-items: center;
  padding: 0 8px;
  cursor: pointer;
  background-color: var(--color-action);
  color: rgb(255, 255, 255);
  border: 1px solid transparent;
  border-radius: 5px;
  text-decoration: none;
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  transition: 0.1s;
  height: 30px;
}

.file-button:hover {
  background-color: var(--color-action-hover);
  color: rgb(255, 255, 255);
}

.file-button:focus-visible {
  outline: 2px solid var(--color-action);
  outline-offset: 2px;
}
</style>
