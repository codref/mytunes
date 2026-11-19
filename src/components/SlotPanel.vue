<template>
  <div class="mt-knob-row">
    <PresetBar kind="slot" :slot-id="slotId" :label="`${label} preset`" />
    <VocalsPanel v-if="slotId === 'vocals'" />
    <template v-else>
      <q-toggle
        :model-value="slot.enabled"
        color="primary"
        :label="`${label} enabled`"
        @update:model-value="(v) => patternStore.setSlotEnabled(slotId, v)"
      />

      <template v-for="(value, key) in slot.knobs" :key="key">
        <div v-if="typeof value === 'number'">
          <div class="mt-label">{{ key }} {{ value }}</div>
          <q-slider
            :model-value="value"
            :min="0"
            :max="100"
            color="primary" :disable="!slot.enabled"
            label
            @update:model-value="(v) => patternStore.setSlotKnob(slotId, key, Number(v))"
          />
        </div>
        <HistoryInput
          v-else
          :model-value="String(value)"
          :field="fieldSlotKnob(slotId, String(key))"
          filled
          dark
          dense
          :label="String(key)" :disable="!slot.enabled"
          @update:model-value="(v) => patternStore.setSlotKnob(slotId, String(key), v)"
        />
      </template>

      <HistoryInput
        :model-value="slot.notes"
        :field="fieldSlotNotes(slotId)"
        filled
        dark
        dense
        type="textarea"
        autogrow
        label="Free-text notes" :disable="!slot.enabled"
        @update:model-value="(v) => patternStore.setSlotNotes(slotId, v)"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import HistoryInput from '@/components/HistoryInput.vue';
import PresetBar from '@/components/PresetBar.vue';
import VocalsPanel from '@/components/VocalsPanel.vue';
import { fieldSlotKnob, fieldSlotNotes } from '@/models/fieldHistory';
import { getSlot, type BandSlotId } from '@/models/pattern';
import { usePatternStore } from '@/stores/pattern';

const props = defineProps<{ slotId: BandSlotId }>();
const patternStore = usePatternStore();

const slot = computed(() => getSlot(patternStore.pattern, props.slotId));
const label = computed(() => props.slotId.charAt(0).toUpperCase() + props.slotId.slice(1));
</script>
