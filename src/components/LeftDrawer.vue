<template>
  <q-drawer
    :model-value="true"
    side="left"
    bordered
    :overlay="overlayExpanded"
    :breakpoint="0"
    :width="340"
    :mini="!leftOpen"
    :mini-width="56"
    behavior="desktop"
    class="left-drawer no-scroll"
    @update:model-value="onDrawerToggle"
  >
    <div v-if="!leftOpen" class="left-rail">
      <button
        type="button"
        class="left-rail__btn"
        aria-label="Open library"
        @click="openMode('library')"
      >
        <q-icon name="album" size="sm" :color="leftMode === 'library' ? 'primary' : undefined" />
        <span class="left-rail__label">Library</span>
        <q-tooltip anchor="center right" self="center left" :delay="300">Library</q-tooltip>
      </button>
      <button
        type="button"
        class="left-rail__btn"
        aria-label="Open versions"
        @click="openMode('versions')"
      >
        <q-icon
          name="library_music"
          size="sm"
          :color="leftMode === 'versions' ? 'primary' : undefined"
        />
        <span v-if="songGenerations.length" class="left-rail__count">{{
          songGenerations.length
        }}</span>
        <span class="left-rail__label">Versions</span>
        <q-tooltip anchor="center right" self="center left" :delay="300">
          {{ songGenerations.length }} version{{ songGenerations.length === 1 ? '' : 's' }}
        </q-tooltip>
      </button>
    </div>

    <div v-else class="left-drawer__body">
      <div class="left-drawer__header row items-center q-px-sm q-py-sm no-wrap">
        <q-btn-toggle
          :model-value="leftMode"
          dense
          no-caps
          toggle-color="primary"
          color="grey-9"
          text-color="grey-4"
          :options="modeOptions"
          class="left-drawer__toggle col-grow"
          @update:model-value="onMode"
        />
        <q-btn flat dense icon="close" class="q-ml-xs" @click="ui.toggleLeft(false)" />
      </div>
      <div class="left-drawer__content">
        <LibraryPanel v-if="leftMode === 'library'" />
        <VersionsPanel v-else />
      </div>
    </div>
  </q-drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { storeToRefs } from 'pinia';
import { useQuasar } from 'quasar';
import LibraryPanel from '@/components/LibraryPanel.vue';
import VersionsPanel from '@/components/VersionsPanel.vue';
import { useLibraryStore } from '@/stores/library';
import { useUiStore, type LeftDrawerMode } from '@/stores/ui';

const $q = useQuasar();
const ui = useUiStore();
const library = useLibraryStore();

const { leftOpen, leftMode } = storeToRefs(ui);
const { songGenerations } = storeToRefs(library);

const modeOptions = [
  { label: 'Library', value: 'library' },
  { label: 'Versions', value: 'versions' },
];

const overlayExpanded = computed(() => leftOpen.value && $q.screen.width < 800);

function onDrawerToggle(value: boolean): void {
  if (!value) ui.toggleLeft(false);
}

function openMode(mode: LeftDrawerMode): void {
  ui.setLeftMode(mode);
  ui.toggleLeft(true);
}

function onMode(mode: LeftDrawerMode): void {
  ui.setLeftMode(mode);
}
</script>

<style scoped>
.left-drawer__body {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

.left-drawer__header {
  flex-shrink: 0;
  border-bottom: 1px solid var(--mt-line);
  gap: 0.15rem;
}

.left-drawer__toggle {
  min-width: 0;
}

.left-drawer__content {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}

.left-rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.85rem;
  width: 100%;
  height: 100%;
  padding: 0.75rem 0.15rem;
}

.left-rail__btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.45rem;
  width: 100%;
  margin: 0;
  padding: 0.35rem 0.1rem;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font: inherit;
}

.left-rail__label {
  writing-mode: vertical-rl;
  text-orientation: mixed;
  font-size: 0.72rem;
  letter-spacing: 0.04em;
  color: var(--mt-muted);
}

.left-rail__count {
  min-width: 1.1rem;
  padding: 0 0.25rem;
  border-radius: 999px;
  background: var(--mt-accent);
  color: var(--mt-accent-ink);
  font-size: 0.68rem;
  font-weight: 650;
  line-height: 1.15rem;
  text-align: center;
}
</style>

<style>
.q-drawer__content.left-drawer {
  position: relative;
  background: linear-gradient(180deg, rgba(36, 31, 25, 0.98), rgba(18, 15, 12, 0.98));
  border-right: 1px solid var(--mt-line);
  overflow: hidden !important;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
</style>
