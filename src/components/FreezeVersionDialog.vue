<template>
  <q-dialog :model-value="modelValue" persistent @update:model-value="emit('update:modelValue', $event)">
    <q-card class="freeze-dialog bg-dark text-grey-2" style="min-width: 360px; max-width: 440px">
      <q-card-section>
        <div class="text-h6">Freeze version</div>
        <div class="text-caption text-grey-5 q-mt-xs">
          Mark this take as a released version and add it to an album. You can freeze multiple takes
          from the same song. Unfreeze anytime — album membership is kept unless you remove the
          track.
        </div>
        <div v-if="generationLabel" class="text-caption text-primary q-mt-sm">
          {{ generationLabel }}
        </div>
      </q-card-section>

      <q-card-section class="q-pt-none">
        <div class="mt-label q-mb-sm">Add to album</div>
        <q-option-group
          v-model="albumChoice"
          :options="albumOptions"
          color="primary"
          dark
          dense
          class="freeze-dialog__options"
        />
        <q-select
          v-if="albumChoice === 'existing'"
          v-model="selectedAlbumId"
          :options="albumSelectOptions"
          emit-value
          map-options
          filled
          dark
          dense
          label="Album"
          class="q-mt-sm"
          :disable="!albumSelectOptions.length"
        />
        <q-input
          v-if="albumChoice === 'new'"
          v-model="newAlbumTitle"
          filled
          dark
          dense
          label="New album title"
          class="q-mt-sm"
          autofocus
        />
      </q-card-section>

      <q-card-actions align="right" class="q-px-md q-pb-md">
        <q-btn flat label="Cancel" color="grey-5" :disable="busy" v-close-popup />
        <q-btn
          unelevated
          color="primary"
          text-color="dark"
          :label="confirmLabel"
          :loading="busy"
          :disable="!canConfirm"
          @click="onConfirm"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useQuasar } from 'quasar';
import type { GenerationRecord } from '@/models/generation';
import { useAlbumsStore } from '@/stores/albums';
import { useLibraryStore } from '@/stores/library';

const props = defineProps<{
  modelValue: boolean;
  generation: GenerationRecord | null;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: boolean];
  frozen: [generationId: string];
}>();

const $q = useQuasar();
const library = useLibraryStore();
const albumsStore = useAlbumsStore();
const { albums } = storeToRefs(albumsStore);

const busy = ref(false);
const albumChoice = ref<'none' | 'existing' | 'new'>('existing');
const selectedAlbumId = ref<string | null>(null);
const newAlbumTitle = ref('');

const albumOptions = [
  { label: 'Freeze without album', value: 'none' },
  { label: 'Add to existing album', value: 'existing' },
  { label: 'Create new album…', value: 'new' },
];

const albumSelectOptions = computed(() =>
  albums.value.map((a) => ({ label: a.title, value: a.id })),
);

const generationLabel = computed(() => {
  const g = props.generation;
  if (!g) return '';
  try {
    return `${g.patternName} · ${g.mode} · ${new Date(g.createdAt).toLocaleString()}`;
  } catch {
    return `${g.patternName} · ${g.mode}`;
  }
});

const canConfirm = computed(() => {
  if (!props.generation?.id) return false;
  if (albumChoice.value === 'existing') return Boolean(selectedAlbumId.value);
  if (albumChoice.value === 'new') return Boolean(newAlbumTitle.value.trim());
  return true;
});

const confirmLabel = computed(() =>
  albumChoice.value === 'none' ? 'Freeze' : 'Freeze & add to album',
);

watch(
  () => props.modelValue,
  async (open) => {
    if (!open) return;
    albumChoice.value = albums.value.length ? 'existing' : 'new';
    selectedAlbumId.value = albums.value[0]?.id ?? null;
    newAlbumTitle.value = '';
    await albumsStore.refresh();
    if (!selectedAlbumId.value && albums.value[0]) {
      selectedAlbumId.value = albums.value[0].id;
    }
    if (!albums.value.length && albumChoice.value === 'existing') {
      albumChoice.value = 'new';
    }
  },
);

async function onConfirm(): Promise<void> {
  const generation = props.generation;
  if (!generation?.id || busy.value) return;
  busy.value = true;
  try {
    let albumId: string | null = null;
    if (albumChoice.value === 'new') {
      const album = await albumsStore.create(newAlbumTitle.value.trim() || 'Untitled Album');
      albumId = album.id;
    } else if (albumChoice.value === 'existing' && selectedAlbumId.value) {
      albumId = selectedAlbumId.value;
    }

    await library.freezeGeneration(generation.id);
    if (albumId) {
      await albumsStore.addTrack(albumId, generation.id);
    }

    $q.notify({ type: 'positive', message: 'Version frozen', timeout: 2200 });
    emit('frozen', generation.id);
    emit('update:modelValue', false);
  } catch (e) {
    $q.notify({
      type: 'negative',
      message: e instanceof Error ? e.message : String(e),
    });
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.freeze-dialog {
  border: 1px solid var(--mt-line);
  border-radius: 8px;
  background: linear-gradient(180deg, var(--mt-bg-elevated), var(--mt-bg)) !important;
}

.freeze-dialog__options :deep(.q-radio__label) {
  font-size: 0.9rem;
}
</style>
