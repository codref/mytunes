<template>
  <q-dialog
    :model-value="modelValue"
    persistent
    @update:model-value="emit('update:modelValue', $event)"
  >
    <q-card class="master-rack mt-panel">
      <q-card-section class="row items-center no-wrap">
        <div class="min-width-0">
          <div class="text-h6">Mastering</div>
          <div class="text-caption text-grey-5 ellipsis">
            {{ generationLabel || 'No take loaded' }}
          </div>
        </div>
        <q-space />
        <q-btn flat dense round icon="close" :disable="rendering" v-close-popup />
      </q-card-section>

      <q-separator dark />

      <q-card-section class="q-pb-sm">
        <div class="text-caption text-grey-5 q-mb-sm">
          Knobs update the sound immediately. Loop a phrase to judge the mix, then render when album
          and video export should use it.
        </div>
        <div class="row items-center no-wrap q-gutter-sm q-mb-sm">
          <q-btn
            flat
            round
            dense
            color="primary"
            :icon="previewClock.playing ? 'pause' : 'play_arrow'"
            :disable="!currentGeneration || rendering"
            @click="togglePreview"
          />
          <span class="preview-time text-caption">{{ formatClock(previewClock.current) }}</span>
          <q-slider
            class="col"
            :model-value="scrubbing ? scrub : previewClock.current"
            :min="0"
            :max="previewClock.duration || 1"
            :step="0.1"
            color="primary"
            :disable="!currentGeneration || !previewClock.duration || rendering"
            @update:model-value="onScrub"
            @change="onScrubEnd"
          />
          <span class="preview-time text-caption">{{ formatClock(previewClock.duration) }}</span>
          <q-btn
            dense
            outline
            :color="previewLoop ? 'primary' : 'grey-6'"
            :label="loopLabel"
            :disable="!currentGeneration || rendering"
            @click="toggleLoop"
          />
        </div>
        <div class="row items-center q-gutter-sm">
          <q-btn-dropdown
            dense
            outline
            color="primary"
            icon="tune"
            label="Preset"
            content-class="bg-dark"
            :disable="!currentGeneration || rendering"
          >
            <q-list dense dark style="min-width: 220px">
              <q-item
                v-for="preset in MASTER_PRESETS"
                :key="preset.id"
                clickable
                v-close-popup
                @click="applyPreset(preset.id)"
              >
                <q-item-section>
                  <q-item-label>{{ preset.label }}</q-item-label>
                  <q-item-label caption>{{ preset.detail }}</q-item-label>
                </q-item-section>
              </q-item>
            </q-list>
          </q-btn-dropdown>

          <q-btn
            dense
            outline
            :color="masterBypass ? 'amber' : 'grey-6'"
            :label="masterBypass ? 'Hearing dry' : 'A/B dry'"
            :disable="!currentGeneration || rendering"
            @click="masterBypass = !masterBypass"
          />

          <q-btn-toggle
            v-model="draft.monitor"
            dense
            unelevated
            toggle-color="primary"
            color="dark"
            text-color="grey-4"
            :disable="!currentGeneration || rendering"
            :options="monitorOptions"
          />

          <q-space />

          <q-btn
            dense
            unelevated
            color="primary"
            icon="graphic_eq"
            label="Render master"
            :loading="rendering"
            :disable="!canRender"
            @click="onRender"
          />
        </div>
        <div class="master-meter q-mt-sm" aria-hidden="true">
          <div class="master-meter__bar" :style="{ width: `${Math.round(masterLevel * 100)}%` }" />
        </div>
        <div
          class="text-caption q-mt-xs"
          :class="status === 'stale' || status === 'unrendered' ? 'text-amber-5' : 'text-grey-5'"
        >
          {{ statusText }}
        </div>
      </q-card-section>

      <q-separator dark />

      <q-card-section class="master-rack__body">
        <div class="master-rack__list">
          <div class="row items-center q-mb-sm">
            <div class="mt-label col-grow">Modules</div>
            <q-btn-dropdown
              dense
              flat
              color="primary"
              icon="add"
              label="Add"
              content-class="bg-dark"
              :disable="!currentGeneration || rendering"
            >
              <q-list dense dark>
                <q-item
                  v-for="item in MASTER_MODULE_TYPES"
                  :key="item.type"
                  clickable
                  v-close-popup
                  @click="addModule(item.type)"
                >
                  <q-item-section>{{ item.label }}</q-item-section>
                </q-item>
              </q-list>
            </q-btn-dropdown>
          </div>

          <div v-if="!draft.chain.length" class="text-caption text-grey-6">
            Empty rack. Add a module or pick the Speakers preset.
          </div>

          <button
            v-for="(mod, index) in draft.chain"
            :key="mod.id"
            type="button"
            class="master-module"
            :class="{
              'master-module--selected': mod.id === selectedId,
              'master-module--off': !mod.enabled,
            }"
            @click="selectedId = mod.id"
          >
            <span class="master-module__name">{{ masterModuleLabel(mod.type) }}</span>
            <span class="master-module__actions">
              <q-btn
                flat
                dense
                round
                size="sm"
                :icon="mod.enabled ? 'power_settings_new' : 'power_off'"
                :color="mod.enabled ? 'primary' : 'grey-6'"
                :disable="rendering"
                @click.stop="updateModule(mod.id, { enabled: !mod.enabled })"
              />
              <q-btn
                flat
                dense
                round
                size="sm"
                icon="arrow_upward"
                color="grey-5"
                :disable="rendering || index === 0"
                @click.stop="move(mod.id, -1)"
              />
              <q-btn
                flat
                dense
                round
                size="sm"
                icon="arrow_downward"
                color="grey-5"
                :disable="rendering || index === draft.chain.length - 1"
                @click.stop="move(mod.id, 1)"
              />
              <q-btn
                flat
                dense
                round
                size="sm"
                icon="close"
                color="grey-5"
                :disable="rendering"
                @click.stop="removeModule(mod.id)"
              />
            </span>
          </button>
        </div>

        <div class="master-rack__controls">
          <div v-if="!selected" class="text-caption text-grey-6">Select a module to edit it.</div>
          <template v-else>
            <div class="text-subtitle2 q-mb-sm">{{ masterModuleLabel(selected.type) }}</div>

            <q-select
              v-if="filterMode"
              :model-value="filterMode"
              :options="FILTER_MODE_OPTIONS"
              label="Mode"
              dark
              dense
              outlined
              emit-value
              map-options
              :disable="rendering"
              class="q-mb-md"
              @update:model-value="setFilterMode"
            />

            <q-toggle
              v-if="pingPong !== null"
              :model-value="pingPong"
              label="Ping-pong"
              dark
              color="primary"
              :disable="rendering"
              @update:model-value="setPingPong"
            />

            <div v-for="field in sliders" :key="field.key" class="master-slider">
              <div class="row justify-between text-caption text-grey-5">
                <span>{{ field.label }}</span>
                <span>{{ formatField(field) }}</span>
              </div>
              <q-slider
                :model-value="field.value"
                :min="field.min"
                :max="field.max"
                :step="field.step"
                color="primary"
                :disable="rendering"
                @update:model-value="(value) => setField(field.key, value)"
              />
            </div>

            <div v-if="eqBands" class="q-gutter-y-md">
              <div v-for="(band, index) in eqBands" :key="EQ_BAND_LABELS[index]">
                <div class="text-caption text-grey-4 q-mb-xs">{{ EQ_BAND_LABELS[index] }}</div>
                <div class="master-slider">
                  <div class="row justify-between text-caption text-grey-5">
                    <span>Frequency</span>
                    <span>{{ band.freq }} Hz</span>
                  </div>
                  <q-slider
                    :model-value="band.freq"
                    :min="20"
                    :max="20000"
                    :step="1"
                    color="primary"
                    :disable="rendering"
                    @update:model-value="(value) => updateBand(index, 'freq', value)"
                  />
                </div>
                <div class="master-slider">
                  <div class="row justify-between text-caption text-grey-5">
                    <span>Gain</span>
                    <span>{{ band.gainDb.toFixed(1) }} dB</span>
                  </div>
                  <q-slider
                    :model-value="band.gainDb"
                    :min="-18"
                    :max="18"
                    :step="0.1"
                    color="primary"
                    :disable="rendering"
                    @update:model-value="(value) => updateBand(index, 'gainDb', value)"
                  />
                </div>
                <div class="master-slider">
                  <div class="row justify-between text-caption text-grey-5">
                    <span>Q</span>
                    <span>{{ band.q.toFixed(1) }}</span>
                  </div>
                  <q-slider
                    :model-value="band.q"
                    :min="0.1"
                    :max="18"
                    :step="0.1"
                    color="primary"
                    :disable="rendering"
                    @update:model-value="(value) => updateBand(index, 'q', value)"
                  />
                </div>
              </div>
            </div>
          </template>
        </div>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useQuasar } from 'quasar';
import {
  masterBypass,
  masterLevel,
  masterPreview,
  previewClock,
  previewLoop,
  previewTransport,
  primeMasterAudio,
  PREVIEW_PHRASE_SECONDS,
} from '@/audio/masterSession';
import type { MasterModuleType, MasterPresetId } from '@/models/masterRack';
import {
  createModule,
  createPresetChain,
  emptyMaster,
  EQ_BAND_LABELS,
  FILTER_MODE_OPTIONS,
  MASTER_MODULE_TYPES,
  MASTER_PRESETS,
  masterExportHint,
  masterModuleLabel,
  masterStatus,
  normalizeMaster,
  normalizeModule,
} from '@/models/masterRack';
import { useLibraryStore } from '@/stores/library';

const props = defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();

const $q = useQuasar();
const library = useLibraryStore();
const { currentGeneration } = storeToRefs(library);

const draft = ref(emptyMaster());
const selectedId = ref<string | null>(null);
const rendering = ref(false);
const scrubbing = ref(false);
const scrub = ref(0);
let hydrating = false;
let previewFrame = 0;

const monitorOptions = [
  { label: 'Full range', value: 'off' },
  { label: 'Mono', value: 'mono' },
  { label: 'Small speaker', value: 'small-speaker' },
];

const generationLabel = computed(() => {
  const generation = currentGeneration.value;
  if (!generation) return '';
  return `${generation.patternName} · ${generation.mode}`;
});

const selected = computed(
  () => draft.value.chain.find((mod) => mod.id === selectedId.value) ?? null,
);

const status = computed(() => masterStatus(draft.value));
const statusText = computed(() => {
  const hint = masterExportHint(status.value);
  if (hint) return hint;
  if (draft.value.chain.length) {
    return 'Modules are bypassed — album and video export use the Lyria mix.';
  }
  return 'Flat — album and video export use the Lyria mix.';
});
const canRender = computed(
  () =>
    Boolean(currentGeneration.value) &&
    draft.value.chain.some((mod) => mod.enabled) &&
    !rendering.value,
);

const filterMode = computed(() => (selected.value?.type === 'filter' ? selected.value.mode : null));
const pingPong = computed(() =>
  selected.value?.type === 'delay' ? selected.value.pingPong : null,
);
const eqBands = computed(() => (selected.value?.type === 'eq' ? selected.value.bands : null));
const loopLabel = computed(() => {
  const loop = previewLoop.value;
  if (!loop) return 'Loop phrase';
  return `Loop ${formatClock(loop.start)}–${formatClock(loop.end)}`;
});

interface SliderField {
  key: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
}

const sliders = computed((): SliderField[] => {
  const mod = selected.value;
  if (!mod) return [];
  switch (mod.type) {
    case 'gain':
      return [field('gainDb', 'Gain', mod.gainDb, -24, 24, 0.1, 'dB')];
    case 'filter':
      return [
        field('freq', 'Frequency', mod.freq, 20, 20000, 1, 'Hz'),
        field('q', 'Q', mod.q, 0.1, 18, 0.1, ''),
      ];
    case 'saturation':
      return [
        field('drive', 'Drive', mod.drive, 0, 1, 0.01, ''),
        field('mix', 'Mix', mod.mix, 0, 1, 0.01, ''),
      ];
    case 'delay':
      return [
        field('timeMs', 'Time', mod.timeMs, 1, 2000, 1, 'ms'),
        field('feedback', 'Feedback', mod.feedback, 0, 0.9, 0.01, ''),
        field('mix', 'Mix', mod.mix, 0, 1, 0.01, ''),
      ];
    case 'reverb':
      return [
        field('decay', 'Decay', mod.decay, 0.2, 8, 0.1, 's'),
        field('size', 'Size', mod.size, 0, 1, 0.01, ''),
        field('damp', 'Damp', mod.damp, 0, 1, 0.01, ''),
        field('preDelayMs', 'Pre-delay', mod.preDelayMs, 0, 200, 1, 'ms'),
        field('mix', 'Mix', mod.mix, 0, 1, 0.01, ''),
      ];
    case 'width':
      return [
        field('width', 'Width', mod.width, 0, 2, 0.01, ''),
        field('bassMonoHz', 'Bass to mono', mod.bassMonoHz, 0, 400, 1, 'Hz'),
      ];
    case 'compressor':
      return [
        field('thresholdDb', 'Threshold', mod.thresholdDb, -60, 0, 0.1, 'dB'),
        field('ratio', 'Ratio', mod.ratio, 1, 20, 0.1, ':1'),
        field('attack', 'Attack', mod.attack, 0.001, 0.5, 0.001, 's'),
        field('release', 'Release', mod.release, 0.01, 1, 0.01, 's'),
        field('makeupDb', 'Makeup', mod.makeupDb, 0, 24, 0.1, 'dB'),
      ];
    case 'limiter':
      return [
        field('ceilingDb', 'Ceiling', mod.ceilingDb, -12, -0.1, 0.1, 'dB'),
        field('release', 'Release', mod.release, 0.01, 0.5, 0.01, 's'),
      ];
    default:
      return [];
  }
});

watch(
  draft,
  () => {
    if (hydrating || !props.modelValue) return;
    const id = currentGeneration.value?.id;
    if (!id) return;
    schedulePreview(id);
  },
  { deep: true, flush: 'sync' },
);

watch(
  () => (props.modelValue ? (currentGeneration.value?.id ?? null) : null),
  (id, prev) => {
    if (!props.modelValue) {
      masterBypass.value = false;
      previewLoop.value = null;
      cancelAnimationFrame(previewFrame);
      if (prev) {
        void library.flushMasterSave().finally(() => {
          if (!props.modelValue) masterPreview.value = null;
        });
      } else {
        masterPreview.value = null;
      }
      return;
    }
    if (prev && prev !== id) void library.flushMasterSave();
    loadFromGeneration();
    armPreview();
  },
);

function schedulePreview(id: string): void {
  primeMasterAudio.value?.();
  cancelAnimationFrame(previewFrame);
  previewFrame = requestAnimationFrame(() => {
    masterPreview.value = {
      id,
      chain: draft.value.chain,
      monitor: draft.value.monitor,
    };
    if (rendering.value) return;
    library.stageMaster(id, {
      ...draft.value,
      updatedAt: new Date().toISOString(),
    });
  });
}

function loadFromGeneration(): void {
  hydrating = true;
  const master = normalizeMaster(currentGeneration.value?.master);
  draft.value = master ?? emptyMaster();
  if (!draft.value.chain.some((mod) => mod.id === selectedId.value)) {
    selectedId.value = draft.value.chain[0]?.id ?? null;
  }
  hydrating = false;
  const id = currentGeneration.value?.id;
  if (id) {
    masterPreview.value = {
      id,
      chain: draft.value.chain,
      monitor: draft.value.monitor,
    };
  }
}

function ensureLoop(from: number): void {
  const duration = previewClock.value.duration;
  let start = Math.max(0, from);
  if (duration > 0 && duration - start < 2) {
    start = Math.max(0, duration - PREVIEW_PHRASE_SECONDS);
  }
  const end =
    duration > 0
      ? Math.min(duration, start + PREVIEW_PHRASE_SECONDS)
      : start + PREVIEW_PHRASE_SECONDS;
  if (end <= start) return;
  previewLoop.value = { start, end };
}

function armPreview(): void {
  primeMasterAudio.value?.();
  const transport = previewTransport.value;
  if (!transport) return;
  ensureLoop(previewClock.value.current);
  if (previewLoop.value) transport.seek(previewLoop.value.start);
  transport.play();
}

function togglePreview(): void {
  primeMasterAudio.value?.();
  const transport = previewTransport.value;
  if (!transport) return;
  if (previewClock.value.playing) {
    transport.pause();
    return;
  }
  if (!previewLoop.value) ensureLoop(previewClock.value.current);
  transport.play();
}

function toggleLoop(): void {
  if (previewLoop.value) {
    previewLoop.value = null;
    return;
  }
  ensureLoop(previewClock.value.current);
}

function onScrub(value: unknown): void {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return;
  scrubbing.value = true;
  scrub.value = n;
}

function onScrubEnd(value: unknown): void {
  scrubbing.value = false;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return;
  previewTransport.value?.seek(n);
  if (previewLoop.value) ensureLoop(n);
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function applyPreset(id: MasterPresetId): void {
  const chain = createPresetChain(id);
  const next = {
    chain,
    monitor: draft.value.monitor,
    updatedAt: new Date().toISOString(),
  } as typeof draft.value;
  if (id !== 'flat' && draft.value.renderedHash) {
    if (draft.value.renderedAt) next.renderedAt = draft.value.renderedAt;
    next.renderedHash = draft.value.renderedHash;
  }
  draft.value = next;
  selectedId.value = chain[0]?.id ?? null;
}

function addModule(type: MasterModuleType): void {
  const mod = createModule(type);
  draft.value = { ...draft.value, chain: [...draft.value.chain, mod] };
  selectedId.value = mod.id;
}

function removeModule(id: string): void {
  const chain = draft.value.chain.filter((mod) => mod.id !== id);
  draft.value = { ...draft.value, chain };
  if (selectedId.value === id) selectedId.value = chain[0]?.id ?? null;
}

function move(id: string, dir: -1 | 1): void {
  const chain = draft.value.chain.slice();
  const index = chain.findIndex((mod) => mod.id === id);
  const target = index + dir;
  if (index < 0 || target < 0 || target >= chain.length) return;
  const [item] = chain.splice(index, 1);
  if (!item) return;
  chain.splice(target, 0, item);
  draft.value = { ...draft.value, chain };
}

function updateModule(id: string, patch: Record<string, unknown>): void {
  const current = draft.value.chain.find((mod) => mod.id === id);
  if (!current) return;
  const next = normalizeModule({ ...current, ...patch, id: current.id, type: current.type }, true);
  if (!next) return;
  draft.value = {
    ...draft.value,
    chain: draft.value.chain.map((mod) => (mod.id === id ? next : mod)),
  };
}

function updateSelected(patch: Record<string, unknown>): void {
  if (!selectedId.value) return;
  updateModule(selectedId.value, patch);
}

function updateBand(index: number, key: 'freq' | 'gainDb' | 'q', value: unknown): void {
  const mod = selected.value;
  if (!mod || mod.type !== 'eq') return;
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return;
  const bands = mod.bands.map((band, bandIndex) =>
    bandIndex === index ? { ...band, [key]: n } : band,
  );
  updateSelected({ bands });
}

function setField(key: string, value: unknown): void {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return;
  updateSelected({ [key]: n });
}

function setFilterMode(value: unknown): void {
  if (value !== 'highpass' && value !== 'lowpass' && value !== 'bandpass' && value !== 'notch')
    return;
  updateSelected({ mode: value });
}

function setPingPong(value: unknown): void {
  updateSelected({ pingPong: value === true });
}

function field(
  key: string,
  label: string,
  value: number,
  min: number,
  max: number,
  step: number,
  suffix: string,
): SliderField {
  return { key, label, value, min, max, step, suffix };
}

function formatField(slider: SliderField): string {
  const digits = slider.step >= 1 ? 0 : slider.step >= 0.1 ? 1 : slider.step >= 0.01 ? 2 : 3;
  const text = slider.value.toFixed(digits);
  return slider.suffix ? `${text} ${slider.suffix}` : text;
}

async function onRender(): Promise<void> {
  const id = currentGeneration.value?.id;
  if (!id || rendering.value || !canRender.value) return;
  cancelAnimationFrame(previewFrame);
  masterPreview.value = {
    id,
    chain: draft.value.chain,
    monitor: draft.value.monitor,
  };
  library.stageMaster(id, {
    ...draft.value,
    updatedAt: new Date().toISOString(),
  });
  rendering.value = true;
  previewTransport.value?.pause();
  try {
    await library.renderGenerationMaster(id);
    loadFromGeneration();
    $q.notify({ type: 'positive', message: 'Master rendered', timeout: 1800 });
  } catch (error) {
    $q.notify({
      type: 'negative',
      message: error instanceof Error ? error.message : String(error),
      timeout: 5000,
    });
  } finally {
    rendering.value = false;
  }
}
</script>

<style scoped>
.master-rack {
  width: 920px;
  max-width: 94vw;
}

.preview-time {
  width: 2.5rem;
  text-align: center;
  font-variant-numeric: tabular-nums;
  color: var(--mt-muted);
}

.master-meter {
  height: 6px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.35);
  overflow: hidden;
}

.master-meter__bar {
  height: 100%;
  background: linear-gradient(90deg, var(--mt-ok), var(--mt-accent));
  width: 0;
}

.master-rack__body {
  display: grid;
  grid-template-columns: 260px 1fr;
  gap: 1rem;
  max-height: min(64vh, 560px);
  overflow: auto;
}

.master-module {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.25rem;
  margin: 0 0 0.35rem;
  padding: 0.2rem 0.2rem 0.2rem 0.55rem;
  border: 1px solid var(--mt-line);
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.18);
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.master-module--selected {
  border-color: var(--mt-accent);
}

.master-module--off {
  opacity: 0.55;
}

.master-module__name {
  flex: 1 1 auto;
  min-width: 0;
}

.master-module__actions {
  display: flex;
  flex: 0 0 auto;
}

.master-slider {
  margin-bottom: 0.35rem;
}

.min-width-0 {
  min-width: 0;
}

@media (max-width: 720px) {
  .master-rack__body {
    grid-template-columns: 1fr;
  }
}
</style>
