<template>
  <div class="bottom-player" :class="{ 'bottom-player--has-cover': Boolean(coverUrl) }">
    <div
      v-if="coverUrl"
      class="bottom-player__cover"
      :style="{ backgroundImage: `url(${coverUrl})` }"
      aria-hidden="true"
    />
    <div v-if="coverUrl" class="bottom-player__scrim" aria-hidden="true" />

    <div class="bottom-player__inner">
      <div class="bottom-player__meta row items-center no-wrap">
        <button
          type="button"
          class="bottom-player__art"
          :style="coverUrl ? { backgroundImage: `url(${coverUrl})` } : undefined"
          :aria-label="coverUrl ? 'Change cover' : 'Set cover'"
          @click="coverDialogOpen = true"
        >
          <q-icon v-if="!coverUrl" name="image" size="22px" />
        </button>
        <div class="bottom-player__text min-width-0">
          <div class="bottom-player__title ellipsis">
            {{ currentGeneration?.patternName || patternName || 'No take loaded' }}
          </div>
          <div class="bottom-player__caption ellipsis">
            <template v-if="currentGeneration">
              {{ currentGeneration.mode }} · {{ formatTime(currentGeneration.createdAt) }} · ${{
                currentGeneration.costUsd.toFixed(2)
              }}
            </template>
            <template v-else>Generate a version to play it here.</template>
          </div>
        </div>
      </div>

      <div class="bottom-player__transport column items-stretch">
        <div class="row items-center justify-center q-gutter-sm">
          <q-btn
            flat
            round
            dense
            :icon="playing ? 'pause' : 'play_arrow'"
            color="primary"
            :disable="!audioSrc"
            @click="togglePlay"
          />
          <span class="bottom-player__time text-caption">{{ formatClock(currentTime) }}</span>
          <div class="bottom-player__seek col-grow">
            <q-slider
              :model-value="currentTime"
              :min="0"
              :max="duration || 1"
              :step="0.1"
              color="primary"
              track-size="8px"
              thumb-size="16px"
              :disable="!audioSrc || !duration"
              @change="seekTo"
              @update:model-value="onSeekPreview"
            />
          </div>
          <span class="bottom-player__time text-caption">{{ formatClock(duration) }}</span>
        </div>
        <div v-if="recallWarning" class="text-caption text-amber-6 text-center">
          {{ recallWarning }}
        </div>
        <div
          v-else-if="currentGeneration?.lyricsMismatch"
          class="text-caption text-amber-5 text-center"
        >
          Heavy lyric rewrite (overlap
          {{ Math.round((currentGeneration.lyricsMatchScore ?? 0) * 100) }}%).
        </div>
        <div
          v-if="masterHint"
          class="text-caption text-center"
          :class="rackStatus === 'clean' ? 'text-grey-5' : 'text-amber-5'"
        >
          {{ masterHint }}
        </div>
      </div>

      <div class="bottom-player__actions row items-center justify-end no-wrap q-gutter-xs">
        <q-btn
          flat
          dense
          size="sm"
          :color="rackStatus === 'stale' || rackStatus === 'unrendered' ? 'amber-5' : 'grey-4'"
          icon="tune"
          :disable="!currentGeneration"
          @click="openRack"
        >
          <q-tooltip>Master this take</q-tooltip>
        </q-btn>
        <q-btn
          flat
          dense
          size="sm"
          color="grey-4"
          icon="image"
          :disable="coverBusy"
          @click="coverDialogOpen = true"
        >
          <q-tooltip>{{ coverUrl ? 'Change cover' : 'Set cover' }}</q-tooltip>
        </q-btn>
        <q-btn
          v-if="coverUrl"
          flat
          dense
          size="sm"
          color="grey-5"
          icon="hide_image"
          :loading="coverBusy"
          @click="onClearCover"
        >
          <q-tooltip>Clear cover</q-tooltip>
        </q-btn>
        <q-btn-dropdown
          v-if="currentGeneration"
          split
          unelevated
          dense
          color="primary"
          text-color="dark"
          icon="archive"
          label="Export"
          content-class="bg-dark"
          :loading="exporting"
          @click="onExportTune"
        >
          <q-list dense dark style="min-width: 200px">
            <q-item clickable v-close-popup @click="onExportTune">
              <q-item-section avatar>
                <q-icon name="archive" color="primary" />
              </q-item-section>
              <q-item-section>
                <q-item-label>Export .tune</q-item-label>
                <q-item-label caption>This take’s source + audio</q-item-label>
              </q-item-section>
            </q-item>
            <q-item clickable v-close-popup @click="exportDialogOpen = true">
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
    </div>

    <audio
      ref="audioEl"
      :key="currentGeneration?.id ?? 'none'"
      :src="audioSrc || undefined"
      crossorigin="anonymous"
      preload="metadata"
      class="bottom-player__audio"
      @timeupdate="onTimeUpdate"
      @loadedmetadata="onLoadedMeta"
      @play="onPlay"
      @pause="onPause"
      @ended="onEnded"
    />

    <VideoExportDialog
      v-model="exportDialogOpen"
      :generation-id="currentGeneration?.id ?? null"
      :generation-label="exportDialogLabel"
      :exporting="exporting"
      @export="onConfirmExportVideo"
    />
    <CoverCropDialog v-model="coverDialogOpen" :saving="coverBusy" @apply="onApplyCover" />
    <MasterRackDialog v-model="masterRackOpen" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useQuasar } from 'quasar';
import CoverCropDialog from '@/components/CoverCropDialog.vue';
import MasterRackDialog from '@/components/MasterRackDialog.vue';
import VideoExportDialog from '@/components/VideoExportDialog.vue';
import { usePlayerRack } from '@/audio/usePlayerRack';
import {
  previewClock,
  previewLoop,
  previewTransport,
  primeMasterAudio,
} from '@/audio/masterSession';
import { masterExportHint, masterStatus } from '@/models/masterRack';
import type { VideoExportOptions } from '@/models/videoExport';
import { useLibraryStore } from '@/stores/library';
import { usePatternStore } from '@/stores/pattern';
import { useUiStore } from '@/stores/ui';

const $q = useQuasar();
const library = useLibraryStore();
const patternStore = usePatternStore();
const ui = useUiStore();
const { currentGeneration, recallWarning, activeSong } = storeToRefs(library);
const { pattern } = storeToRefs(patternStore);
const { masterRackOpen } = storeToRefs(ui);

const audioEl = ref<HTMLAudioElement | null>(null);
const { resume: resumeRack } = usePlayerRack(audioEl);
const playing = ref(false);
const currentTime = ref(0);
const duration = ref(0);
const scrubbing = ref(false);
const coverDialogOpen = ref(false);
const coverBusy = ref(false);
const coverCacheKey = ref(0);
const exportDialogOpen = ref(false);
const exporting = ref(false);
const exportStatus = ref('');
let unsubExportProgress: (() => void) | null = null;

const patternName = computed(() => pattern.value.name);
const audioSrc = computed(
  () => currentGeneration.value?.audioFileUrl || currentGeneration.value?.audioPath || '',
);
const coverUrl = computed(() => {
  const base = activeSong.value?.coverFileUrl;
  if (!base) return '';
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}v=${coverCacheKey.value}`;
});
const exportDialogLabel = computed(() => {
  const g = currentGeneration.value;
  if (!g) return '';
  return `${g.patternName} · ${g.mode} · ${formatTime(g.createdAt)}`;
});
const rackStatus = computed(() => masterStatus(currentGeneration.value?.master));
const masterHint = computed(() => masterExportHint(rackStatus.value));

watch(
  () => currentGeneration.value?.id,
  () => {
    currentTime.value = 0;
    duration.value = 0;
    playing.value = false;
  },
);

onMounted(() => {
  primeMasterAudio.value = resumeRack;
  previewTransport.value = {
    play() {
      const el = audioEl.value;
      if (!el || !audioSrc.value) return;
      resumeRack();
      void el.play();
    },
    pause() {
      audioEl.value?.pause();
    },
    seek(seconds: number) {
      const el = audioEl.value;
      if (!el) return;
      el.currentTime = seconds;
      currentTime.value = seconds;
      publishClock();
    },
  };
  if (!window.mytunes) return;
  unsubExportProgress = window.mytunes.onExportVideoProgress((ev) => {
    if (exporting.value && currentGeneration.value?.id === ev.generationId) {
      const pct = ev.percent != null ? ` ${ev.percent}%` : '';
      exportStatus.value = `${ev.message}${pct}`;
    }
  });
});

onBeforeUnmount(() => {
  if (primeMasterAudio.value === resumeRack) primeMasterAudio.value = null;
  previewTransport.value = null;
  previewLoop.value = null;
  unsubExportProgress?.();
  unsubExportProgress = null;
});

watch(masterRackOpen, (open) => {
  if (open) publishClock();
});

function publishClock(): void {
  const el = audioEl.value;
  previewClock.value = {
    current: el?.currentTime ?? 0,
    duration: el && Number.isFinite(el.duration) ? el.duration : 0,
    playing: Boolean(el && !el.paused),
  };
}

function openRack(): void {
  resumeRack();
  masterRackOpen.value = true;
}

function togglePlay(): void {
  const el = audioEl.value;
  if (!el || !audioSrc.value) return;
  resumeRack();
  if (el.paused) void el.play();
  else el.pause();
}

function onPlay(): void {
  playing.value = true;
  resumeRack();
  publishClock();
}

function onPause(): void {
  playing.value = false;
  publishClock();
}

function onEnded(): void {
  const el = audioEl.value;
  const loop = previewLoop.value;
  if (el && loop) {
    el.currentTime = loop.start;
    void el.play();
    return;
  }
  playing.value = false;
  publishClock();
}

function onTimeUpdate(): void {
  const el = audioEl.value;
  const loop = previewLoop.value;
  if (el && loop && el.currentTime >= loop.end - 0.05) {
    el.currentTime = loop.start;
  }
  if (scrubbing.value || !el) return;
  currentTime.value = el.currentTime;
  if (masterRackOpen.value) publishClock();
}

function onLoadedMeta(): void {
  if (!audioEl.value) return;
  duration.value = Number.isFinite(audioEl.value.duration) ? audioEl.value.duration : 0;
  const loop = previewLoop.value;
  if (loop && duration.value > 0 && (loop.end > duration.value || loop.end <= loop.start)) {
    const start = Math.min(loop.start, Math.max(0, duration.value - 12));
    previewLoop.value = { start, end: Math.min(duration.value, start + 12) };
  }
  if (masterRackOpen.value) publishClock();
}

function onSeekPreview(value: number | null): void {
  if (value == null) return;
  scrubbing.value = true;
  currentTime.value = value;
}

function seekTo(value: number | null): void {
  scrubbing.value = false;
  if (value == null || !audioEl.value) return;
  audioEl.value.currentTime = value;
  currentTime.value = value;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

async function onApplyCover(jpegDataUrl: string): Promise<void> {
  if (coverBusy.value) return;
  coverBusy.value = true;
  try {
    await library.setSongCover(jpegDataUrl);
    coverCacheKey.value += 1;
    coverDialogOpen.value = false;
    $q.notify({ type: 'positive', message: 'Cover saved', timeout: 1600 });
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  } finally {
    coverBusy.value = false;
  }
}

async function onClearCover(): Promise<void> {
  if (coverBusy.value) return;
  coverBusy.value = true;
  try {
    await library.clearSongCover();
    coverCacheKey.value += 1;
    $q.notify({ type: 'positive', message: 'Cover cleared', timeout: 1400 });
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  } finally {
    coverBusy.value = false;
  }
}

async function onExportTune(): Promise<void> {
  const g = currentGeneration.value;
  if (!g || exporting.value) return;
  exporting.value = true;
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
    exporting.value = false;
    exportStatus.value = '';
  }
}

async function onConfirmExportVideo(options: VideoExportOptions): Promise<void> {
  const g = currentGeneration.value;
  if (!g || exporting.value || !window.mytunes) return;
  exporting.value = true;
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
    exporting.value = false;
    exportStatus.value = '';
  }
}
</script>

<style scoped>
.bottom-player {
  position: relative;
  min-height: 92px;
  padding: 0.65rem 1rem 0.75rem;
  background: linear-gradient(180deg, rgba(36, 31, 25, 0.98), rgba(18, 15, 12, 0.98));
  border-top: 1px solid var(--mt-line);
  overflow: hidden;
}

.bottom-player__cover {
  position: absolute;
  inset: 0;
  background-position: center;
  background-size: cover;
  filter: saturate(1.05) blur(10px);
  transform: scale(1.08);
  opacity: 0.35;
  pointer-events: none;
}

.bottom-player__scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    rgba(18, 14, 10, 0.92) 0%,
    rgba(18, 14, 10, 0.78) 40%,
    rgba(18, 14, 10, 0.9) 100%
  );
  pointer-events: none;
}

.bottom-player__inner {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: minmax(160px, 1fr) minmax(280px, 2.2fr) minmax(140px, 1fr);
  gap: 0.75rem 1rem;
  align-items: center;
}

.bottom-player__art {
  width: 52px;
  height: 52px;
  flex: 0 0 auto;
  margin: 0;
  border: 1px solid var(--mt-line);
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.35) center / cover no-repeat;
  color: var(--mt-muted);
  cursor: pointer;
  display: grid;
  place-items: center;
}

.bottom-player__text {
  min-width: 0;
  margin-left: 0.65rem;
}

.bottom-player__title {
  font-size: 0.95rem;
  font-weight: 560;
}

.bottom-player__caption {
  font-size: 0.75rem;
  color: var(--mt-muted);
  margin-top: 0.1rem;
}

.bottom-player__seek {
  min-width: 0;
}

.bottom-player__time {
  width: 2.4rem;
  text-align: center;
  color: var(--mt-muted);
  font-variant-numeric: tabular-nums;
}

.bottom-player__audio {
  display: none;
}

.min-width-0 {
  min-width: 0;
}

@media (max-width: 900px) {
  .bottom-player__inner {
    grid-template-columns: 1fr;
    gap: 0.5rem;
  }

  .bottom-player__actions {
    justify-content: flex-start;
  }
}
</style>
