<template>
  <div class="library-root">
    <div class="library-scroll">
      <div class="library-section">
        <div class="row items-center q-px-sm q-pt-sm q-pb-xs">
          <div class="col-grow mt-label">Albums</div>
          <q-btn flat dense icon="add" size="sm" @click="onNewAlbum">
            <q-tooltip>New album</q-tooltip>
          </q-btn>
        </div>
        <div v-if="!albums.length" class="text-caption text-grey-6 q-px-md q-pb-sm">
          Freeze takes from Versions, or create an album to collect releases.
        </div>
        <div v-else class="library-albums q-px-sm q-pb-sm">
          <button
            v-for="a in albums"
            :key="a.id"
            type="button"
            class="library-album-tile"
            @click="openAlbum(a.id)"
          >
            <div
              class="library-album-tile__art"
              :style="a.coverFileUrl ? { backgroundImage: `url(${a.coverFileUrl})` } : undefined"
            >
              <span v-if="!a.coverFileUrl">{{ albumInitials(a.title) }}</span>
            </div>
            <div class="library-album-tile__title ellipsis">{{ a.title }}</div>
            <div class="library-album-tile__count">{{ a.trackIds.length }}</div>
          </button>
        </div>
      </div>

      <div class="library-section library-section--songs">
        <div class="row items-center q-px-sm q-pt-sm">
          <div class="col-grow mt-label">Songs</div>
        </div>
        <div class="q-px-sm q-pb-xs">
          <q-input
            v-model="search"
            dense
            filled
            dark
            clearable
            debounce="120"
            placeholder="Search songs"
          >
            <template #prepend>
              <q-icon name="search" />
            </template>
          </q-input>
          <div class="row q-gutter-xs q-mt-xs">
            <q-chip
              v-for="f in filters"
              :key="f.id"
              dense
              clickable
              :outline="songFilter !== f.id"
              :color="songFilter === f.id ? 'primary' : 'grey-6'"
              :text-color="songFilter === f.id ? 'dark' : undefined"
              :label="f.label"
              @click="songFilter = f.id"
            />
          </div>
        </div>

        <q-list dense class="library-songs">
          <q-item v-if="!filteredSongs.length">
            <q-item-section class="text-grey-5 text-caption">No songs match.</q-item-section>
          </q-item>
          <q-item
            v-for="s in filteredSongs"
            :key="s.id"
            clickable
            class="mt-version-item library-song"
            :active="selectedId === s.id"
            :class="{ 'library-song--active-studio': activeSong?.id === s.id }"
            @click="selectedId = s.id"
            @dblclick="onOpenSong(s.id)"
          >
            <q-item-section avatar>
              <div
                class="library-song__thumb"
                :style="s.coverFileUrl ? { backgroundImage: `url(${s.coverFileUrl})` } : undefined"
              >
                <q-icon
                  v-if="songsWithFrozen.has(s.id)"
                  name="ac_unit"
                  size="14px"
                  color="primary"
                />
              </div>
            </q-item-section>
            <q-item-section>
              <q-item-label class="ellipsis">{{ s.name }}</q-item-label>
              <q-item-label caption class="ellipsis">
                {{ s.pattern.song.genre || 'Untitled' }} · {{ formatDay(s.updatedAt) }}
              </q-item-label>
            </q-item-section>
          </q-item>
        </q-list>
      </div>
    </div>

    <SongInspector
      :song="selectedSong"
      @open="selectedSong && onOpenSong(selectedSong.id)"
      @delete="onDeleteSelected"
      @open-album="openAlbum"
      @show-versions="onShowVersions"
    />

    <AlbumDialog v-model="albumDialogOpen" :album-id="albumDialogId" @open-song="onOpenSong" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useQuasar } from 'quasar';
import AlbumDialog from '@/components/AlbumDialog.vue';
import SongInspector from '@/components/SongInspector.vue';
import { useConfirmDiscard } from '@/composables/useConfirmDiscard';
import type { GenerationRecord } from '@/models/generation';
import { useAlbumsStore } from '@/stores/albums';
import { useLibraryStore } from '@/stores/library';
import { useUiStore } from '@/stores/ui';

type SongFilter = 'all' | 'frozen' | 'orphan';

const $q = useQuasar();
const library = useLibraryStore();
const albumsStore = useAlbumsStore();
const ui = useUiStore();
const { confirmDiscard } = useConfirmDiscard();

const { songs, activeSong } = storeToRefs(library);
const { albums } = storeToRefs(albumsStore);

const search = ref('');
const songFilter = ref<SongFilter>('all');
const selectedId = ref<string | null>(null);
const albumDialogOpen = ref(false);
const albumDialogId = ref<string | null>(null);
const allGenerations = ref<GenerationRecord[]>([]);

const filters: { id: SongFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'frozen', label: 'Has frozen' },
  { id: 'orphan', label: 'Not on album' },
];

const selectedSong = computed(
  () => songs.value.find((s) => s.id === selectedId.value) ?? null,
);

const gensBySong = computed(() => {
  const map = new Map<string, GenerationRecord[]>();
  for (const g of allGenerations.value) {
    const songId = g.songId || g.patternId;
    if (!songId) continue;
    const list = map.get(songId) ?? [];
    list.push(g);
    map.set(songId, list);
  }
  return map;
});

const songsWithFrozen = computed(() => {
  const set = new Set<string>();
  for (const [songId, gens] of gensBySong.value) {
    if (gens.some((g) => g.frozen)) set.add(songId);
  }
  return set;
});

const songsOnAlbum = computed(() => {
  const set = new Set<string>();
  for (const album of albums.value) {
    for (const genId of album.trackIds) {
      const g = allGenerations.value.find((item) => item.id === genId);
      const songId = g?.songId || g?.patternId;
      if (songId) set.add(songId);
    }
  }
  return set;
});

const filteredSongs = computed(() => {
  const q = search.value.trim().toLowerCase();
  return songs.value.filter((s) => {
    if (songFilter.value === 'frozen' && !songsWithFrozen.value.has(s.id)) return false;
    if (songFilter.value === 'orphan' && songsOnAlbum.value.has(s.id)) return false;
    if (!q) return true;
    const hay = `${s.name} ${s.pattern.song.genre} ${s.pattern.song.mood}`.toLowerCase();
    return hay.includes(q);
  });
});

watch(
  songs,
  (list) => {
    if (selectedId.value && !list.some((s) => s.id === selectedId.value)) {
      selectedId.value = null;
    }
    if (!selectedId.value && activeSong.value) {
      selectedId.value = activeSong.value.id;
    }
  },
  { immediate: true },
);

async function refreshGenerationIndex(): Promise<void> {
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

onMounted(async () => {
  await Promise.all([library.refreshSongs(), albumsStore.refresh(), refreshGenerationIndex()]);
});

function albumInitials(title: string): string {
  return title
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'A';
}

function formatDay(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString();
  } catch {
    return iso;
  }
}

function openAlbum(id: string): void {
  albumDialogId.value = id;
  albumDialogOpen.value = true;
}

async function onOpenSong(id: string): Promise<void> {
  if (!(await confirmDiscard({ message: 'Open this song without saving the current one?' }))) {
    return;
  }
  try {
    await library.openSong(id);
    selectedId.value = id;
  } catch (e) {
    $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
  }
}

function onShowVersions(): void {
  ui.showVersions();
}

function onDeleteSelected(): void {
  const song = selectedSong.value;
  if (!song) return;
  const genIds = (gensBySong.value.get(song.id) ?? []).map((g) => g.id);
  const albumCount = albumsStore.albumsForGenerationIds(genIds).length;
  const bits = [
    songsWithFrozen.value.has(song.id) ? 'This song has frozen takes.' : '',
    albumCount ? `Takes appear on ${albumCount} album${albumCount === 1 ? '' : 's'}.` : '',
    'Delete permanently?',
  ].filter(Boolean);
  $q.dialog({
    title: 'Delete song?',
    message: bits.join(' '),
    cancel: { flat: true, label: 'Cancel' },
    ok: { label: 'Delete', color: 'negative' },
    persistent: true,
  }).onOk(() => {
    void (async () => {
      try {
        await library.deleteSong(song.id);
        selectedId.value = null;
        await Promise.all([albumsStore.refresh(), refreshGenerationIndex()]);
        $q.notify({ type: 'positive', message: 'Song deleted', timeout: 2000 });
      } catch (e) {
        $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
      }
    })();
  });
}

function onNewAlbum(): void {
  $q.dialog({
    title: 'New album',
    prompt: { model: 'Untitled Album', type: 'text', label: 'Title' },
    cancel: true,
    persistent: true,
    ok: { label: 'Create', color: 'primary' },
  }).onOk((title: string) => {
    void (async () => {
      try {
        const album = await albumsStore.create(title);
        openAlbum(album.id);
      } catch (e) {
        $q.notify({ type: 'negative', message: e instanceof Error ? e.message : String(e) });
      }
    })();
  });
}
</script>

<style scoped>
.library-root {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.library-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.library-section--songs {
  border-top: 1px solid var(--mt-line);
}

.library-albums {
  display: flex;
  gap: 0.55rem;
  overflow-x: auto;
  padding-bottom: 0.25rem;
}

.library-album-tile {
  flex: 0 0 auto;
  width: 72px;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  text-align: left;
  font: inherit;
}

.library-album-tile__art {
  width: 72px;
  height: 72px;
  border-radius: 4px;
  border: 1px solid var(--mt-line);
  background: linear-gradient(145deg, #3a3228, #1e1a15) center / cover no-repeat;
  display: grid;
  place-items: center;
  color: var(--mt-muted);
  font-size: 0.85rem;
  font-weight: 600;
  transition: border-color 0.15s ease;
}

.library-album-tile:hover .library-album-tile__art {
  border-color: var(--mt-accent);
}

.library-album-tile__title {
  margin-top: 0.25rem;
  font-size: 0.72rem;
  font-weight: 550;
}

.library-album-tile__count {
  font-size: 0.65rem;
  color: var(--mt-muted);
}

.library-songs {
  padding-bottom: 0.5rem;
}

.library-song__thumb {
  width: 36px;
  height: 36px;
  border-radius: 3px;
  border: 1px solid var(--mt-line);
  background: #2a241c center / cover no-repeat;
  display: grid;
  place-items: center;
}

.library-song--active-studio {
  box-shadow: inset 2px 0 0 var(--mt-accent);
}
</style>
