<template>
  <div v-if="song" class="song-inspector" :class="{ 'song-inspector--open': expanded }">
    <button
      type="button"
      class="song-inspector__toggle row items-center no-wrap"
      :aria-expanded="expanded"
      aria-controls="song-inspector-body"
      @click="expanded = !expanded"
    >
      <div
        class="song-inspector__thumb"
        :style="song.coverFileUrl ? { backgroundImage: `url(${song.coverFileUrl})` } : undefined"
      >
        <span v-if="!song.coverFileUrl">{{ initials }}</span>
      </div>
      <div class="col min-width-0 q-px-sm">
        <div class="song-inspector__title ellipsis">{{ song.name }}</div>
        <div class="text-caption text-grey-5 ellipsis">
          <q-icon
            v-if="frozenCount"
            name="ac_unit"
            size="12px"
            color="primary"
            class="q-mr-xs"
          />
          {{ song.pattern.song.genre || '—' }} · {{ song.pattern.song.mood || '—' }}
          <span v-if="frozenCount"> · {{ frozenCount }} frozen</span>
        </div>
      </div>
      <q-icon
        :name="expanded ? 'expand_more' : 'expand_less'"
        size="20px"
        color="grey-5"
        class="song-inspector__chevron"
      />
    </button>

    <div v-show="expanded" id="song-inspector-body" class="song-inspector__body">
      <div class="song-inspector__hero row no-wrap items-start q-gutter-sm">
        <div
          class="song-inspector__cover"
          :style="song.coverFileUrl ? { backgroundImage: `url(${song.coverFileUrl})` } : undefined"
        >
          <span v-if="!song.coverFileUrl">{{ initials }}</span>
        </div>
        <div class="col min-width-0">
          <div class="row items-center q-gutter-xs">
            <q-chip
              v-if="frozenCount"
              dense
              square
              size="sm"
              color="primary"
              text-color="dark"
              icon="ac_unit"
              :label="`${frozenCount} frozen`"
            />
            <q-chip
              v-for="a in songAlbums"
              :key="a.id"
              dense
              square
              size="sm"
              outline
              color="grey-5"
              :label="a.title"
              clickable
              @click="emit('open-album', a.id)"
            />
          </div>
        </div>
      </div>

      <div class="song-inspector__meta q-mt-md">
        <div class="song-inspector__row">
          <span>BPM</span><strong>{{ song.pattern.song.bpm }}</strong>
        </div>
        <div class="song-inspector__row">
          <span>Key</span><strong>{{ song.pattern.song.key || '—' }}</strong>
        </div>
        <div class="song-inspector__row">
          <span>Meter</span><strong>{{ song.pattern.song.timeSignature || '—' }}</strong>
        </div>
        <div class="song-inspector__row">
          <span>Language</span><strong>{{ song.pattern.song.language || '—' }}</strong>
        </div>
        <div class="song-inspector__row">
          <span>Takes</span><strong>{{ takeCount }}</strong>
        </div>
        <div class="song-inspector__row">
          <span>Frozen</span><strong>{{ frozenCount }}</strong>
        </div>
      </div>

      <div v-if="structureLabel" class="text-caption text-grey-5 q-mt-sm">
        {{ structureLabel }}
      </div>

      <div v-if="rightsLine" class="text-caption text-grey-5 q-mt-xs">{{ rightsLine }}</div>

      <q-expansion-item
        v-if="lyricsText"
        dense
        dark
        expand-separator
        label="Lyrics"
        class="q-mt-sm song-inspector__lyrics"
      >
        <pre class="song-inspector__lyrics-body">{{ lyricsText }}</pre>
      </q-expansion-item>

      <div class="text-caption text-grey-5 q-mt-md">
        Freeze individual takes from the Versions panel to add them to albums.
      </div>

      <div class="row q-gutter-sm q-mt-md">
        <q-btn
          unelevated
          dense
          color="primary"
          text-color="dark"
          icon="open_in_new"
          label="Open"
          class="col"
          @click="emit('open')"
        />
        <q-btn
          outline
          dense
          color="primary"
          icon="library_music"
          label="Versions"
          class="col"
          @click="emit('show-versions')"
        />
      </div>
      <div class="row q-gutter-sm q-mt-sm">
        <q-btn
          flat
          dense
          color="negative"
          icon="delete_outline"
          label="Delete"
          class="col"
          @click="emit('delete')"
        />
      </div>
    </div>
  </div>
  <div v-else class="song-inspector song-inspector--empty text-caption text-grey-5">
    Select a song to inspect metadata or open in the studio.
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type { Song } from '@/models/song';
import { useAlbumsStore } from '@/stores/albums';

const props = defineProps<{
  song: Song | null;
}>();

const emit = defineEmits<{
  open: [];
  delete: [];
  'open-album': [albumId: string];
  'show-versions': [];
}>();

const albumsStore = useAlbumsStore();
const takeCount = ref(0);
const frozenCount = ref(0);
const songGenerationIds = ref<string[]>([]);
/** Collapsed by default so the song list keeps vertical space. */
const expanded = ref(false);

const songAlbums = computed(() =>
  albumsStore.albumsForGenerationIds(songGenerationIds.value),
);

const initials = computed(() => {
  const name = props.song?.name?.trim() || 'S';
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
});

const structureLabel = computed(() => {
  const parts = props.song?.pattern.song.structure ?? [];
  if (!parts.length) return '';
  return parts.join(' → ');
});

const lyricsText = computed(() => props.song?.pattern.lyrics?.text?.trim() || '');

const rightsLine = computed(() => {
  const rights = props.song?.pattern.song.rights;
  if (!rights) return '';
  const bits = [
    rights.composers,
    rights.licensePrimary,
    rights.madeBy ? `made by ${rights.madeBy}` : '',
  ].filter(Boolean);
  return bits.join(' · ');
});

async function refreshTakes(): Promise<void> {
  if (!props.song || !window.mytunes) {
    takeCount.value = 0;
    frozenCount.value = 0;
    songGenerationIds.value = [];
    return;
  }
  try {
    const gens = await window.mytunes.listGenerations({ songId: props.song.id });
    takeCount.value = gens.length;
    frozenCount.value = gens.filter((g) => g.frozen).length;
    songGenerationIds.value = gens.map((g) => g.id);
  } catch {
    takeCount.value = 0;
    frozenCount.value = 0;
    songGenerationIds.value = [];
  }
}

watch(
  () => props.song?.id,
  () => {
    void refreshTakes();
  },
  { immediate: true },
);

onMounted(() => {
  void albumsStore.refresh();
});
</script>

<style scoped>
.song-inspector {
  flex-shrink: 0;
  border-top: 1px solid var(--mt-line);
  background: rgba(0, 0, 0, 0.18);
}

.song-inspector--empty {
  text-align: center;
  padding: 1.25rem 1rem;
}

.song-inspector__toggle {
  width: 100%;
  margin: 0;
  padding: 0.55rem 0.65rem;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.song-inspector__toggle:hover {
  background: rgba(232, 160, 69, 0.06);
}

.song-inspector__thumb {
  width: 36px;
  height: 36px;
  flex: 0 0 36px;
  border-radius: 3px;
  border: 1px solid var(--mt-line);
  background: linear-gradient(145deg, #3a3228, #1e1a15) center / cover no-repeat;
  display: grid;
  place-items: center;
  color: var(--mt-muted);
  font-size: 0.7rem;
  font-weight: 600;
}

.song-inspector__title {
  font-size: 0.88rem;
  font-weight: 600;
}

.song-inspector__chevron {
  flex-shrink: 0;
}

.song-inspector__body {
  padding: 0 0.85rem 1rem;
  max-height: min(52vh, 28rem);
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.song-inspector__cover {
  width: 64px;
  height: 64px;
  flex: 0 0 64px;
  border-radius: 4px;
  border: 1px solid var(--mt-line);
  background: linear-gradient(145deg, #3a3228, #1e1a15) center / cover no-repeat;
  display: grid;
  place-items: center;
  color: var(--mt-muted);
  font-size: 0.95rem;
  font-weight: 600;
}

.song-inspector__meta {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.35rem 0.75rem;
}

.song-inspector__row {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.78rem;
  color: var(--mt-muted);
}

.song-inspector__row strong {
  color: var(--mt-text);
  font-weight: 550;
}

.song-inspector__lyrics-body {
  margin: 0;
  padding: 0.5rem 0.75rem 0.75rem;
  white-space: pre-wrap;
  font-family: var(--mt-font-body);
  font-size: 0.78rem;
  color: var(--mt-text);
  max-height: 10rem;
  overflow: auto;
}
</style>
