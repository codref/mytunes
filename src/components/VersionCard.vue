<template>
  <div
    class="mt-version-item"
    :class="{
      'mt-version-item--active': active,
      'mt-version-item--expanded': expanded,
      'mt-version-item--dragging': dragging,
      'mt-version-item--drop-before': dropBefore,
    }"
    draggable="true"
    @dragstart="onDragStart"
    @dragend="emit('drag-end')"
    @dragover.prevent="onDragOver"
    @dragleave="emit('drag-leave-card')"
    @drop.prevent="onDrop"
  >
    <button type="button" class="mt-version-header" :disabled="busy" @click="emit('toggle')">
      <q-icon name="drag_indicator" size="16px" class="mt-version-drag" />
      <div class="mt-version-header__main">
        <div class="mt-version-title">
          <q-icon
            v-if="generation.frozen"
            name="ac_unit"
            size="14px"
            color="primary"
            class="q-mr-xs"
          />
          {{ generation.mode }} · {{ formatTime(generation.createdAt) }}
        </div>
        <div class="mt-version-caption">
          ${{ generation.costUsd.toFixed(2) }}
          <span v-if="generation.frozen"> · frozen</span>
          <span v-if="rackStatus === 'clean'"> · mastered</span>
          <span v-else-if="rackStatus === 'stale' || rackStatus === 'unrendered'">
            · master pending
          </span>
          <span v-if="!generation.patternSnapshot"> · legacy</span>
          <span v-else-if="active"> · loaded</span>
        </div>
        <div v-if="notesPreview" class="mt-version-notes-preview">{{ notesPreview }}</div>
      </div>
      <q-icon
        :name="expanded ? 'expand_less' : 'expand_more'"
        size="20px"
        class="mt-version-chevron"
      />
    </button>

    <div v-if="expanded" class="mt-version-body">
      <audio
        :src="generation.audioFileUrl || generation.audioPath"
        controls
        class="full-width"
        style="height: 36px"
        @play="onInlinePlay"
      />

      <q-input
        v-model="draft"
        type="textarea"
        autogrow
        dense
        outlined
        dark
        class="q-mt-sm"
        label="Notes"
        placeholder="What works about this take?"
        :disable="savingNotes"
        @blur="onNotesBlur"
      />

      <div class="row q-gutter-sm q-mt-sm">
        <q-btn
          unelevated
          dense
          color="primary"
          icon="history"
          label="Restore"
          :loading="recalling"
          :disable="forking || exporting"
          @click="emit('recall')"
        >
          <q-tooltip>Restore knobs, lyrics, prompt, and audio into the studio</q-tooltip>
        </q-btn>
        <q-btn
          outline
          dense
          color="primary"
          :icon="generation.frozen ? 'lock_open' : 'ac_unit'"
          :label="generation.frozen ? 'Unfreeze' : 'Freeze'"
          :disable="recalling || forking || exporting"
          @click="generation.frozen ? emit('unfreeze') : emit('freeze')"
        >
          <q-tooltip>
            {{
              generation.frozen
                ? 'Unfreeze this take (stays on albums until removed)'
                : 'Freeze this take and add it to an album'
            }}
          </q-tooltip>
        </q-btn>
        <q-btn
          outline
          dense
          color="primary"
          icon="tune"
          label="Master"
          :disable="recalling || forking || exporting"
          @click="emit('master')"
        >
          <q-tooltip>EQ, width, and effects on this stereo mix</q-tooltip>
        </q-btn>
        <q-btn
          outline
          dense
          color="primary"
          icon="call_split"
          label="Fork"
          :loading="forking"
          :disable="recalling || exporting"
          @click="emit('fork')"
        >
          <q-tooltip>New song thread from this take’s knobs, lyrics, and audio</q-tooltip>
        </q-btn>
        <q-btn-dropdown
          split
          outline
          dense
          color="primary"
          icon="archive"
          label="Export"
          content-class="bg-dark"
          :loading="exporting"
          @click="emit('export-tune')"
        >
          <q-list dense dark style="min-width: 200px">
            <q-item clickable v-close-popup @click="emit('export-tune')">
              <q-item-section avatar>
                <q-icon name="archive" color="primary" />
              </q-item-section>
              <q-item-section>
                <q-item-label>Export .tune</q-item-label>
                <q-item-label caption>This take’s source + audio</q-item-label>
              </q-item-section>
            </q-item>
            <q-item clickable v-close-popup @click="emit('export-video')">
              <q-item-section avatar>
                <q-icon name="movie" />
              </q-item-section>
              <q-item-section>
                <q-item-label>Export video</q-item-label>
                <q-item-label caption>MP4 options + SRT</q-item-label>
              </q-item-section>
            </q-item>
          </q-list>
        </q-btn-dropdown>
      </div>
      <div v-if="exportStatus" class="text-caption text-grey-5 q-mt-xs">{{ exportStatus }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { masterStatus } from '@/models/masterRack';
import type { GenerationRecord } from '@/models/generation';

const props = defineProps<{
  generation: GenerationRecord;
  active: boolean;
  expanded: boolean;
  recalling: boolean;
  forking: boolean;
  exporting: boolean;
  savingNotes: boolean;
  exportStatus?: string;
  dragging?: boolean;
  dropBefore?: boolean;
}>();

const emit = defineEmits<{
  toggle: [];
  recall: [];
  freeze: [];
  unfreeze: [];
  fork: [];
  'export-tune': [];
  'export-video': [];
  master: [];
  'update:notes': [text: string];
  'drag-start': [generationId: string];
  'drag-end': [];
  'drop-before': [generationId: string];
  'drag-over-card': [];
  'drag-leave-card': [];
}>();

const draft = ref(props.generation.userNotes ?? '');

watch(
  () => props.generation.userNotes,
  (value) => {
    draft.value = value ?? '';
  },
);

const busy = computed(() => props.recalling || props.forking);
const rackStatus = computed(() => masterStatus(props.generation.master));
const notesPreview = computed(() => {
  const text = draft.value.trim();
  if (!text) return '';
  return text.length > 72 ? `${text.slice(0, 72)}…` : text;
});

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function onDragStart(event: DragEvent): void {
  event.dataTransfer?.setData('text/generation-id', props.generation.id);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  emit('drag-start', props.generation.id);
}

function onDragOver(event: DragEvent): void {
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  emit('drag-over-card');
}

function onDrop(event: DragEvent): void {
  const id = event.dataTransfer?.getData('text/generation-id');
  if (!id || id === props.generation.id) return;
  emit('drop-before', id);
}

function onInlinePlay(event: Event): void {
  const playing = event.target as HTMLAudioElement;
  const root = (event.currentTarget as HTMLElement).closest('.versions-drawer__list');
  if (!root) return;
  root.querySelectorAll('audio').forEach((el) => {
    if (el !== playing) el.pause();
  });
}

function onNotesBlur(): void {
  emit('update:notes', draft.value.trimEnd());
}
</script>

<style scoped>
.mt-version-drag {
  color: rgba(232, 220, 200, 0.4);
  margin-top: 2px;
  flex-shrink: 0;
  cursor: grab;
}

.mt-version-item--dragging {
  opacity: 0.45;
}

.mt-version-item--drop-before {
  box-shadow: inset 0 2px 0 var(--mt-accent);
}
</style>
