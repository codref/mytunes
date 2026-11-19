<template>
  <q-input
    :model-value="modelValue"
    v-bind="$attrs"
    @update:model-value="onUpdate"
    @focus="onFocus"
    @blur="onBlur"
  >
    <template v-if="hasHistory" #append>
      <FieldHistoryButton :field="field" :current="currentText" @restore="onRestore" />
    </template>
  </q-input>
</template>

<script setup lang="ts">
import { computed, nextTick } from 'vue';
import { storeToRefs } from 'pinia';
import FieldHistoryButton from '@/components/FieldHistoryButton.vue';
import { useFieldHistoryStore } from '@/stores/fieldHistory';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  field: string;
  modelValue?: string | number | null | undefined;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: string];
  'user-input': [];
}>();

const history = useFieldHistoryStore();
const { fields } = storeToRefs(history);

const currentText = computed(() => (props.modelValue == null ? '' : String(props.modelValue)));
const hasHistory = computed(() => (fields.value[props.field]?.length ?? 0) > 0);

let focusValue = '';
let suppressBlur = false;

function onFocus(): void {
  focusValue = currentText.value;
}

function onBlur(): void {
  if (suppressBlur) return;
  history.record(props.field, focusValue, currentText.value, 'edit');
  focusValue = currentText.value;
}

function onUpdate(value: string | number | null): void {
  emit('update:modelValue', value == null ? '' : String(value));
  emit('user-input');
}

function onRestore(text: string): void {
  suppressBlur = true;
  history.record(props.field, currentText.value, text, 'edit');
  focusValue = text;
  emit('update:modelValue', text);
  void nextTick(() => {
    suppressBlur = false;
  });
}
</script>
