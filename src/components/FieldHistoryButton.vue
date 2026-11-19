<template>
  <q-btn
    v-if="revisions.length"
    flat
    dense
    round
    icon="history"
    size="xs"
    class="field-history-btn"
    @click.stop
  >
    <q-tooltip :delay="400">Earlier text</q-tooltip>
    <q-menu class="mt-field-history-menu" anchor="bottom right" self="top right" :offset="[0, 6]">
      <q-list dense class="mt-field-history-list">
        <q-item
          v-for="rev in revisions"
          :key="rev.id"
          clickable
          v-close-popup
          @click="emit('restore', rev.text)"
        >
          <q-item-section>
            <div class="mt-field-history-meta">
              <span>{{ formatRevisionAge(rev.at) }}</span>
              <span class="mt-field-history-origin">{{ FIELD_ORIGIN_LABEL[rev.origin] }}</span>
            </div>
            <InlineDiff :previous="rev.text" :current="current" />
          </q-item-section>
        </q-item>
      </q-list>
    </q-menu>
  </q-btn>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { storeToRefs } from 'pinia';
import InlineDiff from '@/components/InlineDiff.vue';
import { FIELD_ORIGIN_LABEL, formatRevisionAge } from '@/models/fieldHistory';
import { useFieldHistoryStore } from '@/stores/fieldHistory';

const props = defineProps<{
  field: string;
  current: string;
}>();

const emit = defineEmits<{
  restore: [text: string];
}>();

const history = useFieldHistoryStore();
const { fields } = storeToRefs(history);

const revisions = computed(() => fields.value[props.field] ?? []);
</script>

<style scoped>
.field-history-btn {
  color: var(--mt-muted);
}

.field-history-btn:hover {
  color: var(--mt-accent);
}
</style>

<style>
.mt-field-history-menu {
  min-width: 280px;
  max-width: min(420px, 86vw);
  background: var(--mt-bg-elevated);
  color: var(--mt-text);
  border: 1px solid var(--mt-line);
}

.mt-field-history-list {
  max-height: 320px;
  overflow-y: auto;
}

.mt-field-history-meta {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.72rem;
  letter-spacing: 0.02em;
  color: var(--mt-muted);
}

.mt-field-history-origin {
  padding: 0 0.35rem;
  border: 1px solid var(--mt-line);
  border-radius: 999px;
  line-height: 1.4;
}
</style>
