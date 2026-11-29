<template>
  <div class="versions-root">
    <div class="versions-toolbar row items-center q-px-sm q-py-sm">
      <div class="col-grow mt-label">Versions</div>
      <q-btn flat dense icon="create_new_folder" @click="onAddFolder">
        <q-tooltip>New folder</q-tooltip>
      </q-btn>
    </div>

    <div
      v-if="!songGenerations.length"
      class="versions-drawer__empty text-grey-5 text-caption q-px-md q-pb-md"
    >
      No versions yet for this song.
      <div class="q-mt-xs">Generate a take, then drag it into a folder.</div>
    </div>

    <div v-else class="versions-drawer__list">
      <div
        v-for="folder in folderSections"
        :key="folder.id || 'inbox'"
        class="versions-folder"
        :class="{ 'versions-folder--drop': dropFolderId === folder.id }"
        @dragover.prevent="onFolderDragOver(folder.id)"
        @dragleave="onFolderDragLeave(folder.id)"
        @drop.prevent="onFolderDrop(folder.id)"
      >
        <div class="versions-folder__header row items-center no-wrap">
          <q-btn
            flat
            dense
            round
            size="sm"
            :icon="collapsed[folder.id] ? 'chevron_right' : 'expand_more'"
            @click="layout.toggleCollapsed(folder.id)"
          />
          <button
            type="button"
            class="versions-folder__title ellipsis"
            @click="layout.toggleCollapsed(folder.id)"
          >
            {{ folder.name }}
            <span class="versions-folder__count">{{ folder.ids.length }}</span>
          </button>
          <q-btn
            v-if="folder.id"
            flat
            dense
            round
            size="sm"
            icon="edit"
            @click="onRenameFolder(folder.id, folder.name)"
          >
            <q-tooltip>Rename</q-tooltip>
          </q-btn>
          <q-btn
            v-if="folder.id"
            flat
            dense
            round
            size="sm"
            icon="delete_outline"
            @click="onRemoveFolder(folder.id)"
          >
            <q-tooltip>Delete folder</q-tooltip>
          </q-btn>
        </div>

        <div v-if="!collapsed[folder.id]">
          <div v-if="!folder.ids.length" class="versions-folder__empty text-caption text-grey-6">
            Drop takes here
          </div>
          <VersionCard
            v-for="g in folder.gens"
            :key="g.id"
            :generation="g"
            :active="currentGeneration?.id === g.id"
            :expanded="expandedId === g.id"
            :recalling="recallingId === g.id"
            :forking="forkingId === g.id"
            :exporting="exportingId === g.id"
            :saving-notes="savingNotesId === g.id"
            :export-status="exportingId === g.id ? exportStatus : ''"
            :dragging="dragId === g.id"
            :drop-before="dropBeforeId === g.id"
            @toggle="toggleExpand(g.id)"
            @recall="onRecall(g)"
            @freeze="onFreeze(g)"
            @unfreeze="onUnfreeze(g)"
            @fork="onFork(g)"
            @export-tune="onExportTune(g)"
            @export-video="onExportVideo(g)"
            @master="onMaster(g)"
            @update:notes="(text) => onNotes(g, text)"
            @drag-start="onDragStart"
            @drag-end="onDragEnd"
            @drop-before="(id) => onDropBefore(id, folder.id, g.id)"
            @drag-over-card="dropBeforeId = g.id"
            @drag-leave-card="dropBeforeId = dropBeforeId === g.id ? null : dropBeforeId"
          />
        </div>
      </div>
    </div>

    <div class="versions-drawer__hint text-caption text-grey-6 q-pa-sm">
      Drag takes into folders. Expand for notes, Master, Freeze, Restore, Fork, and export.
    </div>

    <VideoExportDialog
      v-model="exportDialogOpen"
      :generation-id="exportDialogGeneration?.id ?? null"
      :generation-label="exportDialogLabel"
      :exporting="
        Boolean(exportingId && exportDialogGeneration && exportingId === exportDialogGeneration.id)
      "
      @export="onConfirmExportVideo"
    />

    <FreezeVersionDialog v-model="freezeDialogOpen" :generation="freezeGeneration" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useQuasar } from 'quasar';
import FreezeVersionDialog from '@/components/FreezeVersionDialog.vue';
import VersionCard from '@/components/VersionCard.vue';
import VideoExportDialog from '@/components/VideoExportDialog.vue';
import { primeMasterAudio } from '@/audio/masterSession';
import type { GenerationRecord } from '@/models/generation';
import { UNFILED_FOLDER_ID } from '@/models/versionLayout';
import type { VideoExportOptions } from '@/models/videoExport';
import { useLibraryStore } from '@/stores/library';
import { useUiStore } from '@/stores/ui';
import { useVersionLayoutStore } from '@/stores/versionLayout';

const $q = useQuasar();
const library = useLibraryStore();
const ui = useUiStore();
const layout = useVersionLayoutStore();

const { songGenerations, currentGeneration } = storeToRefs(library);
const { folders, membership, collapsed } = storeToRefs(layout);

const recallingId = ref<string | null>(null);
const forkingId = ref<string | null>(null);
const exportingId = ref<string | null>(null);
const exportStatus = ref('');
const savingNotesId = ref<string | null>(null);
const expandedId = ref<string | null>(null);
const dragId = ref<string | null>(null);
const dropBeforeId = ref<string | null>(null);
const dropFolderId = ref<string | null>(null);
const exportDialogOpen = ref(false);
const exportDialogGeneration = ref<GenerationRecord | null>(null);
const freezeDialogOpen = ref(false);
const freezeGeneration = ref<GenerationRecord | null>(null);
let unsubExportProgress: (() => void) | null = null;

const gensById = computed(() => {
  const map = new Map<string, GenerationRecord>();
  for (const g of songGenerations.value) map.set(g.id, g);
  return map;
});

const folderSections = computed(() => {
  const sections: { id: string; name: string; ids: string[]; gens: GenerationRecord[] }[] = [
    {
      id: UNFILED_FOLDER_ID,
      name: 'Inbox',
      ids: membership.value[UNFILED_FOLDER_ID] ?? [],
      gens: [],
    },
    ...folders.value.map((folder) => ({
      id: folder.id,
      name: folder.name,
      ids: membership.value[folder.id] ?? [],
      gens: [] as GenerationRecord[],
    })),
  ];
  for (const section of sections) {
    section.gens = section.ids
      .map((id) => gensById.value.get(id))
      .filter((g): g is GenerationRecord => Boolean(g));
  }
  return sections;
});

const exportDialogLabel = computed(() => {
  const g = exportDialogGeneration.value;
  if (!g) return '';
  return `${g.patternName} · ${g.mode} · ${formatTime(g.createdAt)}`;
});

watch(
  () => songGenerations.value.map((g) => g.id).join('|'),
  () => {
    layout.syncGenerations(songGenerations.value.map((g) => g.id));
  },
  { immediate: true },
);

onMounted(() => {
  if (!window.mytunes) return;
  unsubExportProgress = window.mytunes.onExportVideoProgress((ev) => {
    if (exportingId.value && ev.generationId === exportingId.value) {
      const pct = ev.percent != null ? ` ${ev.percent}%` : '';
      exportStatus.value = `${ev.message}${pct}`;
    }
  });
});

onBeforeUnmount(() => {
  unsubExportProgress?.();
  unsubExportProgress = null;
});

function toggleExpand(id: string): void {
  expandedId.value = expandedId.value === id ? null : id;
}

function onDragStart(id: string): void {
  dragId.value = id;
}

function onDragEnd(): void {
  dragId.value = null;
  dropBeforeId.value = null;
  dropFolderId.value = null;
}

function onDropBefore(generationId: string, folderId: string, beforeId: string): void {
  dropBeforeId.value = beforeId;
  layout.move(generationId, folderId, beforeId);
  onDragEnd();
}

function onFolderDragOver(folderId: string): void {
  dropFolderId.value = folderId;
}

function onFolderDragLeave(folderId: string): void {
  if (dropFolderId.value === folderId) dropFolderId.value = null;
}

function onFolderDrop(folderId: string): void {
  const id = dragId.value;
  if (!id) return;
  layout.move(id, folderId, null);
  onDragEnd();
}

function onAddFolder(): void {
  $q.dialog({
    title: 'New folder',
    prompt: { model: 'Folder', type: 'text', label: 'Name' },
    cancel: true,
    persistent: true,
    ok: { label: 'Create', color: 'primary' },
  }).onOk((name: string) => {
    layout.addFolder(name);
  });
}

function onRenameFolder(folderId: string, current: string): void {
  $q.dialog({
    title: 'Rename folder',
    prompt: { model: current, type: 'text', label: 'Name' },
    cancel: true,
    persistent: true,
    ok: { label: 'Rename', color: 'primary' },
  }).onOk((name: string) => {
    layout.renameFolder(folderId, name);
  });
}

function onRemoveFolder(folderId: string): void {
  $q.dialog({
    title: 'Delete folder?',
    message: 'Takes move back to Inbox. The audio is not deleted.',
    cancel: true,
    persistent: true,
    ok: { label: 'Delete', color: 'negative' },
  }).onOk(() => {
    layout.removeFolder(folderId);
  });
}

async function onNotes(g: GenerationRecord, text: string): Promise<void> {
  const prev = g.userNotes ?? '';
  if (text === prev) return;
  savingNotesId.value = g.id;
  try {
    await library.updateGenerationNotes(g.id, text);
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  } finally {
    savingNotesId.value = null;
  }
}

function onMaster(g: GenerationRecord): void {
  primeMasterAudio.value?.();
  library.auditionGeneration(g);
  ui.openMasterRack();
}

async function onRecall(g: GenerationRecord): Promise<void> {
  if (recallingId.value) return;
  recallingId.value = g.id;
  try {
    await library.recallGeneration(g);
    $q.notify({
      type: 'positive',
      message: `Restored ${g.mode} · ${formatTime(g.createdAt)}`,
      timeout: 1800,
    });
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  } finally {
    recallingId.value = null;
  }
}

function onFreeze(g: GenerationRecord): void {
  freezeGeneration.value = g;
  freezeDialogOpen.value = true;
}

function onUnfreeze(g: GenerationRecord): void {
  $q.dialog({
    title: 'Unfreeze version?',
    message: 'This take can leave album track lists only if you remove it from each album.',
    cancel: { flat: true, label: 'Cancel' },
    ok: { label: 'Unfreeze', color: 'primary' },
    persistent: true,
  }).onOk(() => {
    void (async () => {
      try {
        await library.unfreezeGeneration(g.id);
        $q.notify({ type: 'positive', message: 'Version unfrozen', timeout: 2000 });
      } catch (e) {
        $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
      }
    })();
  });
}

function onFork(g: GenerationRecord): void {
  $q.dialog({
    title: 'Fork song thread',
    prompt: {
      model: `${g.patternName} (fork)`,
      type: 'text',
      label: 'New song name',
    },
    cancel: true,
    persistent: true,
    ok: { label: 'Fork', color: 'primary' },
  }).onOk((name: string) => {
    void (async () => {
      forkingId.value = g.id;
      try {
        const song = await library.forkFromGeneration(g, name);
        expandedId.value = null;
        $q.notify({ type: 'positive', message: `Forked as ${song.name}`, timeout: 2200 });
      } catch (e) {
        $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
      } finally {
        forkingId.value = null;
      }
    })();
  });
}

async function onExportTune(g: GenerationRecord): Promise<void> {
  if (exportingId.value) return;
  exportingId.value = g.id;
  exportStatus.value = 'Packing .tune…';
  try {
    const result = await library.exportTuneGeneration(g.id);
    if (!result) return;
    $q.notify({
      type: 'positive',
      message: 'Exported take as .tune',
      timeout: 2800,
      actions: [
        {
          label: 'Reveal',
          color: 'white',
          handler: () => {
            void window.mytunes?.revealInFolder(result.path);
          },
        },
      ],
    });
  } catch (e) {
    $q.notify({
      type: 'negative',
      message: e instanceof Error ? e.message : String(e),
      timeout: 5000,
    });
  } finally {
    exportingId.value = null;
    exportStatus.value = '';
  }
}

function onExportVideo(g: GenerationRecord): void {
  if (exportingId.value) return;
  exportDialogGeneration.value = g;
  exportDialogOpen.value = true;
}

async function onConfirmExportVideo(options: VideoExportOptions): Promise<void> {
  const g = exportDialogGeneration.value;
  if (!g || exportingId.value || !window.mytunes) return;
  exportingId.value = g.id;
  exportStatus.value = 'Preparing video…';
  try {
    const result = await window.mytunes.exportVideo(g.id, options);
    exportDialogOpen.value = false;
    const cuesNote =
      result.cueCount > 0
        ? ` · ${result.cueCount} captions`
        : options.writeSrt
          ? ' · no captions'
          : '';
    $q.notify({
      type: 'positive',
      message: `Exported waveform video${cuesNote}`,
      timeout: 2800,
      actions: [
        {
          label: 'Reveal',
          color: 'white',
          handler: () => {
            void window.mytunes?.revealInFolder(result.mp4Path);
          },
        },
      ],
    });
  } catch (e) {
    $q.notify({
      type: 'negative',
      message: e instanceof Error ? e.message : String(e),
      timeout: 5000,
    });
  } finally {
    exportingId.value = null;
    exportStatus.value = '';
  }
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}
</script>

<style scoped>
.versions-root {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  flex-wrap: nowrap;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

.versions-toolbar {
  flex-shrink: 0;
  border-bottom: 1px solid var(--mt-line);
  gap: 0.15rem;
}

.versions-drawer__empty {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
}

.versions-drawer__hint {
  flex: 0 0 auto;
}

.versions-drawer__list {
  flex: 1 1 auto;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0.35rem 0.5rem 0.75rem;
}

.versions-folder {
  margin-bottom: 0.55rem;
  border: 1px solid transparent;
  border-radius: 4px;
}

.versions-folder--drop {
  border-color: var(--mt-accent);
  background: rgba(232, 160, 69, 0.08);
}

.versions-folder__header {
  gap: 0.15rem;
  min-width: 0;
  padding: 0.15rem 0.1rem;
}

.versions-folder__title {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  padding: 0.2rem 0.15rem;
  border: 0;
  background: transparent;
  color: var(--mt-text);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 560;
  letter-spacing: 0.02em;
  text-align: left;
  cursor: pointer;
}

.versions-folder__count {
  margin-left: 0.35rem;
  color: var(--mt-muted);
  font-weight: 450;
}

.versions-folder__empty {
  padding: 0.55rem 0.75rem 0.75rem;
  border: 1px dashed var(--mt-line);
  border-radius: 4px;
  margin: 0 0.25rem 0.35rem;
  text-align: center;
}
</style>
