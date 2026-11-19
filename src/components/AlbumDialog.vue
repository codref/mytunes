<template>
  <q-dialog
    :model-value="modelValue"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <q-card class="album-dialog mt-panel" style="width: min(560px, 94vw)">
      <q-card-section class="row items-center no-wrap">
        <div class="text-h6 ellipsis">{{ album?.title || 'Album' }}</div>
        <q-space />
        <q-btn flat dense round icon="close" v-close-popup />
      </q-card-section>

      <q-separator dark />

      <q-card-section v-if="album" class="q-gutter-md">
        <div class="row items-start q-gutter-md no-wrap">
          <div class="album-dialog__cover-wrap">
            <div
              class="album-dialog__cover"
              :style="
                album.coverFileUrl ? { backgroundImage: `url(${album.coverFileUrl})` } : undefined
              "
            >
              <span v-if="!album.coverFileUrl">{{ initials }}</span>
            </div>
            <div class="row q-gutter-xs q-mt-sm">
              <q-btn outline dense size="sm" color="primary" label="Set cover" @click="coverOpen = true" />
              <q-btn
                v-if="album.coverFileUrl"
                flat
                dense
                size="sm"
                color="grey-5"
                label="Clear"
                :loading="coverBusy"
                @click="onClearCover"
              />
            </div>
          </div>
          <div class="col">
            <q-input
              v-model="titleDraft"
              filled
              dark
              dense
              label="Title"
              @blur="onRename"
              @keyup.enter="onRename"
            />
            <div class="text-caption text-grey-5 q-mt-sm">
              {{ album.trackIds.length }} track{{ album.trackIds.length === 1 ? '' : 's' }} · updated
              {{ formatTime(album.updatedAt) }}
            </div>
          </div>
        </div>

        <div>
          <div class="row items-center q-mb-sm">
            <div class="mt-label col-grow">Extra images</div>
            <q-btn
              outline
              dense
              size="sm"
              color="primary"
              label="Add image"
              icon="add_photo_alternate"
              :loading="imageBusy"
              @click="onAddImage"
            />
          </div>
          <div v-if="album.images.length" class="album-dialog__images">
            <div
              v-for="img in album.images"
              :key="img.id"
              class="album-dialog__image-tile"
            >
              <div
                class="album-dialog__image-thumb"
                :style="img.fileUrl ? { backgroundImage: `url(${img.fileUrl})` } : undefined"
              />
              <div class="album-dialog__image-meta ellipsis">{{ img.name }}</div>
              <q-btn
                flat
                dense
                round
                size="sm"
                icon="close"
                color="grey-5"
                class="album-dialog__image-remove"
                :disable="imageBusy"
                @click="onRemoveImage(img.id)"
              >
                <q-tooltip>Remove image</q-tooltip>
              </q-btn>
            </div>
          </div>
          <div v-else class="text-caption text-grey-5">
            Optional photos or booklet pages — included in the zip export.
          </div>
        </div>

        <div class="row items-center">
          <div class="mt-label col-grow">Tracks (frozen versions)</div>
          <q-btn outline dense size="sm" color="primary" label="Add takes" icon="playlist_add">
            <q-menu dark>
              <q-list dense style="min-width: 260px; max-height: 280px" class="scroll">
                <q-item v-if="!addableTakes.length">
                  <q-item-section class="text-grey-5">
                    Freeze a take first, or all frozen takes are already here
                  </q-item-section>
                </q-item>
                <q-item
                  v-for="g in addableTakes"
                  :key="g.id"
                  clickable
                  v-close-popup
                  @click="onAddTrack(g.id)"
                >
                  <q-item-section>
                    <q-item-label>{{ g.patternName }}</q-item-label>
                    <q-item-label caption>
                      {{ g.mode }} · {{ formatTime(g.createdAt) }}
                    </q-item-label>
                  </q-item-section>
                  <q-item-section side>
                    <q-icon name="ac_unit" color="primary" size="16px" />
                  </q-item-section>
                </q-item>
              </q-list>
            </q-menu>
          </q-btn>
        </div>

        <q-list dense bordered dark class="album-dialog__tracks rounded-borders">
          <q-item v-if="!tracks.length">
            <q-item-section class="text-grey-5 text-caption">No tracks yet.</q-item-section>
          </q-item>
          <q-item
            v-for="(track, index) in tracks"
            :key="track.id"
            class="album-dialog__track"
            :class="{ 'album-dialog__track--drop': dropIndex === index }"
            @dragover.prevent="onDragOver(index)"
            @dragleave="dropIndex = dropIndex === index ? null : dropIndex"
            @drop.prevent="onDrop(track.id)"
          >
            <q-item-section side class="album-dialog__reorder">
              <div
                class="album-dialog__handle"
                draggable="true"
                title="Drag to reorder"
                @dragstart.stop="onDragStart(track.id, index, $event)"
                @dragend="onDragEnd"
                @click.stop
              >
                <q-icon name="drag_indicator" size="18px" color="grey-5" />
              </div>
              <div class="column">
                <q-btn
                  flat
                  dense
                  round
                  size="xs"
                  icon="keyboard_arrow_up"
                  color="grey-5"
                  :disable="index === 0"
                  @click.stop="onMoveRelative(track.id, -1)"
                >
                  <q-tooltip>Move up</q-tooltip>
                </q-btn>
                <q-btn
                  flat
                  dense
                  round
                  size="xs"
                  icon="keyboard_arrow_down"
                  color="grey-5"
                  :disable="index === tracks.length - 1"
                  @click.stop="onMoveRelative(track.id, 1)"
                >
                  <q-tooltip>Move down</q-tooltip>
                </q-btn>
              </div>
            </q-item-section>
            <q-item-section avatar>
              <div class="album-dialog__index">{{ index + 1 }}</div>
            </q-item-section>
            <q-item-section
              class="album-dialog__track-main"
              @click="emit('open-song', track.songId || track.patternId)"
            >
              <q-item-label class="ellipsis">
                {{ track.patternName }}
                <q-icon
                  v-if="track.frozen"
                  name="ac_unit"
                  size="14px"
                  color="primary"
                  class="q-ml-xs"
                />
              </q-item-label>
              <q-item-label caption>
                {{ track.mode }} · {{ formatTime(track.createdAt) }}
              </q-item-label>
            </q-item-section>
            <q-item-section side>
              <q-btn
                flat
                dense
                round
                size="sm"
                icon="remove_circle_outline"
                color="grey-5"
                @click.stop="onRemoveTrack(track.id)"
              >
                <q-tooltip>Remove from album</q-tooltip>
              </q-btn>
            </q-item-section>
          </q-item>
        </q-list>
      </q-card-section>

      <q-card-actions v-if="album" align="between" class="q-px-md q-pb-md">
        <q-btn flat color="negative" label="Delete album" @click="onDeleteAlbum" />
        <div class="row q-gutter-xs">
          <q-btn
            outline
            color="primary"
            label="Export zip"
            icon="folder_zip"
            :loading="exportBusy"
            :disable="!canExport"
            @click="onExportZip"
          />
          <q-btn flat color="grey-5" label="Close" v-close-popup />
        </div>
      </q-card-actions>
    </q-card>
  </q-dialog>

  <CoverCropDialog v-model="coverOpen" :saving="coverBusy" @apply="onApplyCover" />
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useQuasar } from 'quasar';
import CoverCropDialog from '@/components/CoverCropDialog.vue';
import type { GenerationRecord } from '@/models/generation';
import { useAlbumsStore } from '@/stores/albums';

const props = defineProps<{
  modelValue: boolean;
  albumId: string | null;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: boolean];
  'open-song': [songId: string];
}>();

const $q = useQuasar();
const albumsStore = useAlbumsStore();
const { albums } = storeToRefs(albumsStore);

const titleDraft = ref('');
const coverOpen = ref(false);
const coverBusy = ref(false);
const imageBusy = ref(false);
const exportBusy = ref(false);
const dragFromId = ref<string | null>(null);
const dropIndex = ref<number | null>(null);
const allGenerations = ref<GenerationRecord[]>([]);

const album = computed(() =>
  props.albumId ? albums.value.find((a) => a.id === props.albumId) ?? null : null,
);

const gensById = computed(() => {
  const map = new Map<string, GenerationRecord>();
  for (const g of allGenerations.value) map.set(g.id, g);
  return map;
});

const tracks = computed(() => {
  if (!album.value) return [] as GenerationRecord[];
  return album.value.trackIds
    .map((id) => gensById.value.get(id))
    .filter((g): g is GenerationRecord => Boolean(g));
});

const addableTakes = computed(() => {
  if (!album.value) return allGenerations.value.filter((g) => g.frozen);
  const onAlbum = new Set(album.value.trackIds);
  return allGenerations.value.filter((g) => g.frozen && !onAlbum.has(g.id));
});

const canExport = computed(() => {
  if (!album.value) return false;
  return (
    tracks.value.length > 0 ||
    Boolean(album.value.coverFileUrl) ||
    album.value.images.length > 0
  );
});

const initials = computed(() => {
  const title = album.value?.title?.trim() || 'A';
  return title
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
});

async function refreshGenerations(): Promise<void> {
  if (!window.mytunes) {
    allGenerations.value = [];
    return;
  }
  try {
    allGenerations.value = await window.mytunes.listGenerations();
  } catch {
    allGenerations.value = [];
  }
}

watch(
  () => [props.modelValue, props.albumId, album.value?.title] as const,
  () => {
    titleDraft.value = album.value?.title ?? '';
    if (props.modelValue) void refreshGenerations();
  },
);

onMounted(() => {
  void refreshGenerations();
});

async function onRename(): Promise<void> {
  if (!album.value) return;
  const next = titleDraft.value.trim();
  if (!next || next === album.value.title) return;
  try {
    await albumsStore.rename(album.value.id, next);
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  }
}

async function onAddTrack(generationId: string): Promise<void> {
  if (!album.value) return;
  try {
    await albumsStore.addTrack(album.value.id, generationId);
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  }
}

async function onRemoveTrack(generationId: string): Promise<void> {
  if (!album.value) return;
  try {
    await albumsStore.removeTrack(album.value.id, generationId);
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  }
}

function onDragStart(generationId: string, index: number, event: DragEvent): void {
  dragFromId.value = generationId;
  dropIndex.value = index;
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', generationId);
  }
}

function onDragOver(index: number): void {
  if (dragFromId.value == null) return;
  dropIndex.value = index;
}

function onDragEnd(): void {
  dragFromId.value = null;
  dropIndex.value = null;
}

async function onDrop(toGenerationId: string): Promise<void> {
  if (!album.value || !dragFromId.value) return;
  const fromId = dragFromId.value;
  onDragEnd();
  if (fromId === toGenerationId) return;
  try {
    await albumsStore.moveTrack(album.value.id, fromId, toGenerationId);
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  }
}

async function onMoveRelative(generationId: string, delta: -1 | 1): Promise<void> {
  if (!album.value) return;
  const index = tracks.value.findIndex((t) => t.id === generationId);
  if (index < 0) return;
  const target = tracks.value[index + delta];
  if (!target) return;
  try {
    await albumsStore.moveTrack(album.value.id, generationId, target.id);
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  }
}

async function onApplyCover(jpegDataUrl: string): Promise<void> {
  if (!album.value || coverBusy.value) return;
  coverBusy.value = true;
  try {
    await albumsStore.setCover(album.value.id, jpegDataUrl);
    coverOpen.value = false;
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  } finally {
    coverBusy.value = false;
  }
}

async function onClearCover(): Promise<void> {
  if (!album.value || coverBusy.value) return;
  coverBusy.value = true;
  try {
    await albumsStore.clearCover(album.value.id);
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  } finally {
    coverBusy.value = false;
  }
}

async function onAddImage(): Promise<void> {
  if (!album.value || imageBusy.value || !window.mytunes) return;
  imageBusy.value = true;
  try {
    const picked = await window.mytunes.pickImageFile();
    if (picked.canceled) return;
    const nameHint = picked.path.split(/[/\\]/).pop() || 'image';
    await albumsStore.addImage(album.value.id, picked.dataUrl, nameHint);
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  } finally {
    imageBusy.value = false;
  }
}

async function onRemoveImage(imageId: string): Promise<void> {
  if (!album.value || imageBusy.value) return;
  imageBusy.value = true;
  try {
    await albumsStore.removeImage(album.value.id, imageId);
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  } finally {
    imageBusy.value = false;
  }
}

async function onExportZip(): Promise<void> {
  if (!album.value || exportBusy.value) return;
  exportBusy.value = true;
  try {
    const result = await albumsStore.exportZip(album.value.id);
    if (!result) return;
    const parts = [`${result.trackCount} track${result.trackCount === 1 ? '' : 's'}`];
    if (result.skippedTracks) {
      parts.push(`${result.skippedTracks} missing`);
    }
    const imageTotal =
      result.imageCount + result.songArtCount + (result.hasCover ? 1 : 0);
    parts.push(`${imageTotal} image${imageTotal === 1 ? '' : 's'}`);
    $q.notify({
      type: 'positive',
      message: `Exported ${parts.join(' · ')}`,
      timeout: 3000,
    });
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  } finally {
    exportBusy.value = false;
  }
}

function onDeleteAlbum(): void {
  if (!album.value) return;
  const id = album.value.id;
  $q.dialog({
    title: 'Delete album?',
    message: 'Takes stay in your library. Only this album collection is removed.',
    cancel: { flat: true, label: 'Cancel' },
    ok: { label: 'Delete', color: 'negative' },
    persistent: true,
  }).onOk(() => {
    void (async () => {
      try {
        await albumsStore.remove(id);
        emit('update:modelValue', false);
        $q.notify({ type: 'positive', message: 'Album deleted', timeout: 2000 });
      } catch (e) {
        $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
      }
    })();
  });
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
.album-dialog {
  border: 1px solid var(--mt-line);
}

.album-dialog__cover-wrap {
  flex: 0 0 auto;
}

.album-dialog__cover {
  width: 140px;
  height: 140px;
  border-radius: 4px;
  border: 1px solid var(--mt-line);
  background: linear-gradient(145deg, #3a3228, #1e1a15) center / cover no-repeat;
  display: grid;
  place-items: center;
  color: var(--mt-muted);
  font-size: 1.4rem;
  font-weight: 600;
}

.album-dialog__images {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.album-dialog__image-tile {
  position: relative;
  width: 88px;
}

.album-dialog__image-thumb {
  width: 88px;
  height: 66px;
  border-radius: 4px;
  border: 1px solid var(--mt-line);
  background: #1e1a15 center / cover no-repeat;
}

.album-dialog__image-meta {
  font-size: 0.7rem;
  color: var(--mt-muted);
  margin-top: 2px;
}

.album-dialog__image-remove {
  position: absolute;
  top: -6px;
  right: -6px;
  background: rgba(20, 16, 12, 0.85);
}

.album-dialog__tracks {
  max-height: 280px;
  overflow: auto;
}

.album-dialog__reorder {
  display: flex;
  align-items: center;
  gap: 2px;
  padding-right: 0;
}

.album-dialog__handle {
  cursor: grab;
  display: grid;
  place-items: center;
  padding: 4px 2px;
  touch-action: none;
}

.album-dialog__handle:active {
  cursor: grabbing;
}

.album-dialog__index {
  width: 1.5rem;
  text-align: center;
  color: var(--mt-muted);
  font-size: 0.8rem;
}

.album-dialog__track-main {
  cursor: pointer;
  min-width: 0;
}

.album-dialog__track--drop {
  background: rgba(232, 160, 69, 0.1);
}
</style>
