<template>
  <q-layout view="hHh lpr fFf" class="bg-transparent">
    <q-header elevated class="mt-header" height-hint="48">
      <q-toolbar class="mt-toolbar">
        <q-btn
          flat
          dense
          icon="library_music"
          class="q-mr-xs"
          :color="leftOpen ? 'primary' : undefined"
          @click="ui.toggleLeft()"
        >
          <q-tooltip>Library & versions</q-tooltip>
        </q-btn>
        <div class="mt-brand q-mr-lg">myTunes</div>
        <div class="mt-song-meta row items-center no-wrap q-mr-md">
          <div class="mt-song-meta__text ellipsis">
            <span class="mt-song-meta__title">{{ songTitle }}</span>
            <span class="text-caption text-grey-5"> · {{ versionLabel }}</span>
            <span v-if="isDirty" class="text-caption text-primary"> · unsaved</span>
          </div>
          <q-btn flat dense round icon="edit" size="sm" class="q-ml-xs" @click="onRename">
            <q-tooltip>Rename song</q-tooltip>
          </q-btn>
        </div>
        <q-space />
        <BudgetBar />
        <q-btn flat dense icon="tune" class="q-ml-sm" @click="ui.openSettings()">
          <q-tooltip>Settings</q-tooltip>
        </q-btn>
        <q-btn
          flat
          dense
          icon="chat"
          class="q-ml-xs"
          :color="assistantOpen ? 'primary' : undefined"
          @click="assistant.toggleOpen()"
        >
          <q-tooltip>Assistant</q-tooltip>
        </q-btn>
      </q-toolbar>
    </q-header>

    <LeftDrawer />
    <AssistantDrawer />

    <q-page-container>
      <router-view />
    </q-page-container>

    <q-footer elevated class="mt-footer" height-hint="92">
      <BottomPlayer />
    </q-footer>

    <SettingsDialog v-model="settingsOpen" />
  </q-layout>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { storeToRefs } from 'pinia';
import { useQuasar } from 'quasar';
import AssistantDrawer from '@/components/assistant/AssistantDrawer.vue';
import BottomPlayer from '@/components/BottomPlayer.vue';
import BudgetBar from '@/components/BudgetBar.vue';
import LeftDrawer from '@/components/LeftDrawer.vue';
import SettingsDialog from '@/components/SettingsDialog.vue';
import { useAlbumsStore } from '@/stores/albums';
import { useAssistantStore } from '@/stores/assistant';
import { useLibraryStore } from '@/stores/library';
import { usePatternStore } from '@/stores/pattern';
import { useUiStore } from '@/stores/ui';

const $q = useQuasar();
const ui = useUiStore();
const assistant = useAssistantStore();
const libraryStore = useLibraryStore();
const patternStore = usePatternStore();
const albumsStore = useAlbumsStore();

const { settingsOpen, leftOpen } = storeToRefs(ui);
const { open: assistantOpen } = storeToRefs(assistant);
const { activeSong, isDirty, songGenerations } = storeToRefs(libraryStore);
const { pattern } = storeToRefs(patternStore);

const songTitle = computed(() => pattern.value.name || activeSong.value?.name || 'Untitled song');

onMounted(() => {
  void assistant.refreshConversations();
  void albumsStore.refresh();
});

const versionLabel = computed(() => {
  const n = songGenerations.value.length;
  const frozen = songGenerations.value.filter((g) => g.frozen).length;
  if (n === 0) return 'No versions';
  const base = n === 1 ? '1 version' : `${n} versions`;
  return frozen ? `${base} · ${frozen} frozen` : base;
});

function onRename() {
  $q.dialog({
    title: 'Rename song',
    prompt: {
      model: pattern.value.name || activeSong.value?.name || 'Untitled Song',
      type: 'text',
      label: 'Song name',
    },
    cancel: true,
    persistent: true,
    ok: { label: 'Rename', color: 'primary' },
  }).onOk((name: string) => {
    const trimmed = name.trim() || 'Untitled Song';
    patternStore.pattern.name = trimmed;
    if (activeSong.value) {
      activeSong.value = { ...activeSong.value, name: trimmed };
    }
  });
}
</script>

<style scoped>
.mt-header {
  background: linear-gradient(180deg, rgba(36, 31, 25, 0.98), rgba(26, 22, 18, 0.95));
  border-bottom: 1px solid var(--mt-line);
}

.mt-toolbar {
  min-height: 48px;
  padding-top: 4px;
  padding-bottom: 4px;
}

.mt-footer {
  background: transparent;
}

.mt-song-meta {
  min-width: 0;
  max-width: min(48vw, 34rem);
}

.mt-song-meta__text {
  min-width: 0;
}

.mt-song-meta__title {
  font-size: 0.95rem;
  font-weight: 500;
}
</style>
