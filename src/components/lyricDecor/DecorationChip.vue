<template>
  <NodeViewWrapper
    as="span"
    class="lyric-chip-wrap"
    :class="{ 'is-selected': selected }"
    contenteditable="false"
  >
    <span class="lyric-chip">
      <span class="lyric-chip__grip" data-drag-handle title="Drag">
        <q-icon name="drag_indicator" size="14px" />
      </span>
      <button type="button" class="lyric-chip__label" @mousedown.stop.prevent @click="open = !open">
        <q-icon :name="icon" size="14px" />
        {{ label }}
      </button>
      <button
        type="button"
        class="lyric-chip__x"
        title="Remove"
        @mousedown.stop.prevent
        @click="deleteNode()"
      >
        <q-icon name="close" size="12px" />
      </button>
      <q-menu
        v-model="open"
        dark
        no-parent-event
        no-focus
        no-refocus
        :persistent="popups > 0"
        anchor="bottom left"
        self="top left"
        :offset="[0, 6]"
        @mousedown.stop
      >
        <div class="lyric-chip-form" @mousedown.stop>
          <div class="mt-label">{{ formTitle }}</div>
          <div v-if="caption" class="text-caption text-grey-5">{{ caption }}</div>
          <template v-if="decoration.type === 'singer'">
            <q-input
              :model-value="decoration.name"
              filled
              dark
              dense
              label="Name"
              @update:model-value="(v) => setAttr('name', String(v ?? ''))"
            />
            <div class="lyric-chip-form__row">
              <q-select
                :model-value="decoration.gender"
                :options="genderOptions"
                filled
                dark
                dense
                emit-value
                map-options
                label="Gender"
                @popup-show="popupShow"
                @popup-hide="popupHide"
                @update:model-value="(v) => setAttr('gender', String(v ?? ''))"
              />
              <q-select
                :model-value="decoration.range"
                :options="rangeOptions"
                filled
                dark
                dense
                label="Range"
                @popup-show="popupShow"
                @popup-hide="popupHide"
                @update:model-value="(v) => setAttr('range', String(v ?? ''))"
              />
            </div>
            <div class="lyric-chip-form__row">
              <q-select
                :model-value="decoration.timbre"
                :options="timbreOptions"
                filled
                dark
                dense
                use-input
                hide-selected
                fill-input
                input-debounce="0"
                label="Timbre"
                @filter="filterTimbre"
                @popup-show="popupShow"
                @popup-hide="popupHide"
                @update:model-value="(v) => setAttr('timbre', String(v ?? ''))"
              />
              <q-input
                :model-value="decoration.delivery"
                filled
                dark
                dense
                label="Delivery"
                @update:model-value="(v) => setAttr('delivery', String(v ?? ''))"
              />
            </div>
            <q-select
              :model-value="decoration.language"
              :options="languages"
              filled
              dark
              dense
              label="Language"
              @popup-show="popupShow"
              @popup-hide="popupHide"
              @update:model-value="(v) => setAttr('language', String(v ?? ''))"
            />
            <q-input
              :model-value="decoration.notes"
              filled
              dark
              dense
              autogrow
              type="textarea"
              label="Part description"
              @update:model-value="(v) => setAttr('notes', String(v ?? ''))"
            />
            <q-select
              :model-value="decoration.together"
              :options="togetherOptions"
              filled
              dark
              dense
              clearable
              use-input
              hide-selected
              fill-input
              new-value-mode="add-unique"
              input-debounce="0"
              label="Together"
              hint="Optional, when another singer sits beside this chip. The first filled one wins"
              @filter="filterTogether"
              @popup-show="popupShow"
              @popup-hide="popupHide"
              @update:model-value="(v) => setAttr('together', v == null ? '' : String(v))"
            />
          </template>
          <template v-else-if="decoration.type === 'pace'">
            <div class="lyric-chip-form__row">
              <q-input
                :model-value="decoration.bpm"
                filled
                dark
                dense
                label="BPM"
                @update:model-value="(v) => setAttr('bpm', String(v ?? ''))"
              />
              <q-select
                :model-value="decoration.meter"
                :options="meters"
                filled
                dark
                dense
                label="Meter"
                @popup-show="popupShow"
                @popup-hide="popupHide"
                @update:model-value="(v) => setAttr('meter', String(v ?? ''))"
              />
            </div>
            <q-input
              :model-value="decoration.feel"
              filled
              dark
              dense
              label="Feel"
              hint="gentle waltz, driving beat"
              @update:model-value="(v) => setAttr('feel', String(v ?? ''))"
            />
          </template>
          <template v-else-if="decoration.type === 'instrument'">
            <q-input
              v-if="!stored.ref"
              :model-value="decoration.name"
              filled
              dark
              dense
              label="Instrument"
              @update:model-value="(v) => setAttr('name', String(v ?? ''))"
            />
            <q-input
              v-for="knob in textKnobs"
              :key="knob.key"
              :model-value="knob.value"
              filled
              dark
              dense
              :label="knob.label"
              @update:model-value="(v) => setKnob(knob.key, String(v ?? ''))"
            />
            <q-input
              v-if="stored.ref"
              :model-value="slotNotes"
              filled
              dark
              dense
              autogrow
              type="textarea"
              label="Part notes"
              @update:model-value="(v) => setSlotNotes(String(v ?? ''))"
            />
            <q-input
              :model-value="decoration.detail"
              filled
              dark
              dense
              autogrow
              type="textarea"
              label="What it does here"
              @update:model-value="(v) => setAttr('detail', String(v ?? ''))"
            />
          </template>
          <template v-else-if="decoration.type === 'key'">
            <q-select
              :model-value="decoration.value"
              :options="keyOptions"
              filled
              dark
              dense
              use-input
              hide-selected
              fill-input
              input-debounce="0"
              label="Key"
              @filter="filterKeys"
              @popup-show="popupShow"
              @popup-hide="popupHide"
              @update:model-value="(v) => setAttr('value', String(v ?? ''))"
            />
          </template>
          <template v-else-if="decoration.type === 'effect'">
            <q-input
              :model-value="decoration.name"
              filled
              dark
              dense
              label="Name"
              @update:model-value="(v) => setAttr('name', String(v ?? ''))"
            />
            <q-input
              :model-value="decoration.description"
              filled
              dark
              dense
              autogrow
              type="textarea"
              label="What it does"
              hint="completely dry vocal, zero reverb, whispered in the ear"
              @update:model-value="(v) => setAttr('description', String(v ?? ''))"
            />
          </template>
          <template v-else>
            <div class="mt-label">Intensity {{ decoration.value }}/10</div>
            <q-slider
              :model-value="intensity"
              :min="1"
              :max="10"
              color="primary"
              label
              @update:model-value="(v) => setAttr('value', String(v ?? 5))"
            />
          </template>
          <q-btn flat dense color="negative" label="Remove" @click="remove" />
        </div>
      </q-menu>
    </span>
  </NodeViewWrapper>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3';
import {
  attrsToDecoration,
  clampIntensityText,
  decorationLabel,
  encodeDecorationValue,
  intensityToEnergy,
  resolveDecoration,
  sourceCaption,
} from '@/models/lyricDecorations';
import {
  BAND_SLOT_IDS,
  LYRIA_LANGUAGES,
  MUSIC_KEYS,
  TIME_SIGNATURES,
  VOCAL_GENDER_OPTIONS,
  VOCAL_RANGE_OPTIONS,
  VOCAL_TIMBRE_OPTIONS,
  type BandSlotId,
  type VocalGender,
} from '@/models/pattern';
import { lyricDecorActive } from '@/components/lyricDecor/lyricDecorationNode';
import { usePatternStore } from '@/stores/pattern';

const props = defineProps(nodeViewProps);
const patternStore = usePatternStore();
const { pattern } = storeToRefs(patternStore);
const open = ref(false);
const popups = ref(0);

watch(lyricDecorActive, (active) => {
  if (!active) open.value = false;
});
onBeforeUnmount(() => {
  open.value = false;
});

function popupShow() {
  popups.value += 1;
}

function popupHide() {
  popups.value = Math.max(0, popups.value - 1);
}
const TOGETHER_OPTIONS = [
  'close harmony',
  'unison',
  'call and response',
  'octave apart',
  'one leads, one shadows',
  'trade the line',
];

const timbreOptions = ref<string[]>([...VOCAL_TIMBRE_OPTIONS]);
const togetherOptions = ref<string[]>([...TOGETHER_OPTIONS]);
const keyOptions = ref<string[]>([...MUSIC_KEYS]);

const languages = [...LYRIA_LANGUAGES];
const rangeOptions = [...VOCAL_RANGE_OPTIONS];
const meters = [...TIME_SIGNATURES];
const genderOptions = VOCAL_GENDER_OPTIONS.map((gender) => ({
  label: gender === '' ? 'Unspecified' : gender.charAt(0).toUpperCase() + gender.slice(1),
  value: gender,
}));

const stored = computed(() => attrsToDecoration(props.node.attrs));
const decoration = computed(() => resolveDecoration(stored.value, pattern.value));
const caption = computed(() => (stored.value.ref ? sourceCaption(decoration.value) : ''));
const textKnobs = computed(() => {
  const slot = instrumentSlot();
  if (!slot) return [];
  return Object.entries(slot.knobs)
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    .map(([key, value]) => ({
      key,
      label: key.charAt(0).toUpperCase() + key.slice(1),
      value,
    }));
});
const slotNotes = computed(() => instrumentSlot()?.notes ?? '');
const label = computed(() => decorationLabel(decoration.value));
const intensity = computed(() =>
  Number(clampIntensityText(decoration.value.type === 'intensity' ? decoration.value.value : '5')),
);

const icon = computed(() => {
  switch (decoration.value.type) {
    case 'singer':
      return 'mic';
    case 'pace':
      return 'speed';
    case 'instrument':
      return 'music_note';
    case 'key':
      return 'piano';
    case 'intensity':
      return 'graphic_eq';
    case 'effect':
      return 'waves';
  }
});

const formTitle = computed(() => {
  switch (decoration.value.type) {
    case 'singer':
      return 'Singer';
    case 'pace':
      return 'Pace';
    case 'instrument':
      return 'Instrument';
    case 'key':
      return 'Key';
    case 'intensity':
      return 'Intensity';
    case 'effect':
      return 'Effect';
  }
});

function instrumentSlot() {
  const current = stored.value;
  if (current.type !== 'instrument' || !isInstrumentId(current.ref)) return undefined;
  return pattern.value.slots.find((slot) => slot.id === current.ref);
}

function isInstrumentId(id: string): id is Exclude<BandSlotId, 'vocals'> {
  return id !== 'vocals' && (BAND_SLOT_IDS as readonly string[]).includes(id);
}

function setKnob(key: string, value: string) {
  const slot = instrumentSlot();
  if (!slot) return;
  patternStore.setSlotKnob(slot.id, key, encodeDecorationValue(value));
}

function setSlotNotes(value: string) {
  const slot = instrumentSlot();
  if (!slot) return;
  patternStore.setSlotNotes(slot.id, value);
}

function setAttr(key: string, value: string) {
  const next =
    stored.value.type === 'effect' && key === 'description'
      ? value.replace(/[{}|]/g, ' ')
      : stored.value.type === 'intensity' && key === 'value'
        ? clampIntensityText(value)
        : encodeDecorationValue(value);
  if (writeShared(key, next)) return;
  props.updateAttributes({ [key]: next });
}

/** Shared fields write the vocal, instrument, or song. Local color stays on this chip. */
function writeShared(key: string, value: string): boolean {
  const current = stored.value;
  if (!current.ref) return false;
  if (current.type === 'singer') {
    if (key === 'notes' || key === 'together') return false;
    if (key === 'language') {
      pattern.value.song.language = value;
      return true;
    }
    if (key === 'name' || key === 'range' || key === 'timbre' || key === 'delivery') {
      patternStore.updateVocalVoice(current.ref, { [key]: value });
      return true;
    }
    if (key === 'gender') {
      patternStore.updateVocalVoice(current.ref, { gender: value as VocalGender });
      return true;
    }
    return false;
  }
  if (current.type === 'instrument') {
    return key !== 'detail';
  }
  if (current.type === 'pace') {
    if (key === 'feel') return false;
    if (key === 'bpm') {
      const bpm = Number(value);
      if (Number.isFinite(bpm)) pattern.value.song.bpm = Math.round(bpm);
      return true;
    }
    if (key === 'meter') {
      pattern.value.song.timeSignature = value;
      return true;
    }
    return false;
  }
  if (current.type === 'key' && key === 'value') {
    pattern.value.song.key = value;
    return true;
  }
  if (current.type === 'intensity' && key === 'value') {
    pattern.value.song.energy = intensityToEnergy(value);
    return true;
  }
  if (current.type === 'effect' && (key === 'name' || key === 'description')) {
    const effect = pattern.value.effects.find((item) => item.id === current.ref);
    if (!effect) return false;
    patternStore.updateLyricEffect(
      current.ref,
      key === 'name' ? { name: value } : { description: value },
    );
    return true;
  }
  return false;
}

function remove() {
  open.value = false;
  props.deleteNode();
}

function filterTimbre(val: string, update: (fn: () => void) => void) {
  update(() => {
    const needle = val.toLowerCase();
    timbreOptions.value = needle
      ? VOCAL_TIMBRE_OPTIONS.filter((timbre) => timbre.includes(needle))
      : [...VOCAL_TIMBRE_OPTIONS];
  });
}

function filterTogether(val: string, update: (fn: () => void) => void) {
  update(() => {
    const needle = val.toLowerCase();
    const options = needle
      ? TOGETHER_OPTIONS.filter((option) => option.includes(needle))
      : [...TOGETHER_OPTIONS];
    if (needle && !options.some((option) => option.toLowerCase() === needle)) options.unshift(val);
    togetherOptions.value = options;
  });
}

function filterKeys(val: string, update: (fn: () => void) => void) {
  update(() => {
    const needle = val.toLowerCase();
    const options = needle
      ? MUSIC_KEYS.filter((key) => key.toLowerCase().includes(needle))
      : [...MUSIC_KEYS];
    if (needle && !options.some((key) => key.toLowerCase() === needle)) options.unshift(val);
    keyOptions.value = options;
  });
}
</script>

<style scoped>
.lyric-chip-wrap {
  display: inline-flex;
  vertical-align: middle;
  margin: 0 0.15rem;
}

.lyric-chip-wrap.is-selected .lyric-chip {
  box-shadow: 0 0 0 1px var(--mt-accent);
}

.lyric-chip {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  gap: 0.1rem;
  border: 1px solid var(--mt-line);
  background: #241f19;
  color: var(--mt-text);
  border-radius: 999px;
  line-height: 1.2;
}

.lyric-chip__grip {
  display: inline-flex;
  align-items: center;
  padding: 0.15rem 0.1rem 0.15rem 0.3rem;
  color: var(--mt-muted);
  cursor: grab;
}

.lyric-chip__label,
.lyric-chip__x {
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.lyric-chip__label {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.15rem 0.2rem;
  max-width: 16rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lyric-chip__x {
  display: inline-flex;
  align-items: center;
  padding: 0.15rem 0.35rem 0.15rem 0.1rem;
  color: var(--mt-muted);
}

.lyric-chip-form {
  display: grid;
  gap: 0.65rem;
  width: min(22rem, 80vw);
  padding: 0.85rem;
  background: var(--mt-panel);
}

.lyric-chip-form__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 0.65rem;
}

.lyric-chip-form__row > * {
  min-width: 0;
}
</style>
