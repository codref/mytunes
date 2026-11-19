import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { createAlbum, type Album } from '@/models/album';
import { toIpcPayload } from '@/models/ipc';

export const useAlbumsStore = defineStore('albums', () => {
  const albums = ref<Album[]>([]);

  const albumById = computed(() => {
    const map = new Map<string, Album>();
    for (const a of albums.value) map.set(a.id, a);
    return map;
  });

  async function refresh(): Promise<void> {
    if (!window.mytunes) return;
    albums.value = await window.mytunes.listAlbums();
  }

  /** Albums that include this generation take. */
  function albumsForGeneration(generationId: string): Album[] {
    if (!generationId) return [];
    return albums.value.filter((a) => a.trackIds.includes(generationId));
  }

  /**
   * Albums that include any take belonging to songId.
   * Pass the song's generation ids (caller resolves them).
   */
  function albumsForGenerationIds(generationIds: string[]): Album[] {
    if (!generationIds.length) return [];
    const set = new Set(generationIds);
    return albums.value.filter((a) => a.trackIds.some((id) => set.has(id)));
  }

  async function create(title: string): Promise<Album> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const album = createAlbum({ title });
    const saved = await window.mytunes.saveAlbum(toIpcPayload(album));
    await refresh();
    return saved;
  }

  async function rename(id: string, title: string): Promise<Album> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const existing = albumById.value.get(id) ?? (await window.mytunes.loadAlbum(id));
    if (!existing) throw new Error('Album not found');
    const saved = await window.mytunes.saveAlbum(
      toIpcPayload({ ...existing, title: title.trim() || existing.title }),
    );
    await refresh();
    return saved;
  }

  async function remove(id: string): Promise<void> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    await window.mytunes.deleteAlbum(id);
    await refresh();
  }

  async function save(album: Album): Promise<Album> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const saved = await window.mytunes.saveAlbum(toIpcPayload(album));
    await refresh();
    return saved;
  }

  async function addTrack(albumId: string, generationId: string): Promise<Album> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const existing = albumById.value.get(albumId) ?? (await window.mytunes.loadAlbum(albumId));
    if (!existing) throw new Error('Album not found');
    if (existing.trackIds.includes(generationId)) return existing;
    return save({ ...existing, trackIds: [...existing.trackIds, generationId] });
  }

  async function removeTrack(albumId: string, generationId: string): Promise<Album> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const existing = albumById.value.get(albumId) ?? (await window.mytunes.loadAlbum(albumId));
    if (!existing) throw new Error('Album not found');
    return save({
      ...existing,
      trackIds: existing.trackIds.filter((id) => id !== generationId),
    });
  }

  /**
   * Reorder by generation id so missing takes in trackIds cannot shift the wrong row.
   * Moves `fromGenerationId` to the current slot of `toGenerationId`.
   */
  async function moveTrack(
    albumId: string,
    fromGenerationId: string,
    toGenerationId: string,
  ): Promise<Album> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const existing = albumById.value.get(albumId) ?? (await window.mytunes.loadAlbum(albumId));
    if (!existing) throw new Error('Album not found');
    if (!fromGenerationId || !toGenerationId || fromGenerationId === toGenerationId) {
      return existing;
    }
    const trackIds = [...existing.trackIds];
    const fromIndex = trackIds.indexOf(fromGenerationId);
    const toIndex = trackIds.indexOf(toGenerationId);
    if (fromIndex < 0 || toIndex < 0) return existing;
    const [item] = trackIds.splice(fromIndex, 1);
    if (!item) return existing;
    trackIds.splice(toIndex, 0, item);
    return save({ ...existing, trackIds });
  }

  async function setCover(albumId: string, jpegBase64: string): Promise<Album> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const updated = await window.mytunes.setAlbumCover(albumId, jpegBase64);
    await refresh();
    return updated;
  }

  async function clearCover(albumId: string): Promise<Album> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const updated = await window.mytunes.clearAlbumCover(albumId);
    await refresh();
    return updated;
  }

  async function addImage(
    albumId: string,
    jpegBase64: string,
    nameHint?: string,
  ): Promise<Album> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const updated = await window.mytunes.addAlbumImage(albumId, jpegBase64, nameHint);
    await refresh();
    return updated;
  }

  async function removeImage(albumId: string, imageId: string): Promise<Album> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const updated = await window.mytunes.removeAlbumImage(albumId, imageId);
    await refresh();
    return updated;
  }

  async function exportZip(albumId: string): Promise<{
    path: string;
    trackCount: number;
    skippedTracks: number;
    imageCount: number;
    songArtCount: number;
    hasCover: boolean;
  } | null> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const result = await window.mytunes.exportAlbumZip(albumId);
    if (result.canceled) return null;
    await window.mytunes.revealInFolder(result.path);
    return {
      path: result.path,
      trackCount: result.trackCount,
      skippedTracks: result.skippedTracks,
      imageCount: result.imageCount,
      songArtCount: result.songArtCount,
      hasCover: result.hasCover,
    };
  }

  return {
    albums,
    albumById,
    refresh,
    albumsForGeneration,
    albumsForGenerationIds,
    create,
    rename,
    remove,
    save,
    addTrack,
    removeTrack,
    moveTrack,
    setCover,
    clearCover,
    addImage,
    removeImage,
    exportZip,
  };
});
