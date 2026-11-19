import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { toIpcPayload } from '@/models/ipc';
import {
  emptyVersionLayout,
  moveGeneration,
  syncMembership,
  UNFILED_FOLDER_ID,
  type SongVersionLayout,
  type VersionFolder,
} from '@/models/versionLayout';

const PERSIST_DELAY_MS = 250;

export const useVersionLayoutStore = defineStore('versionLayout', () => {
  const boundId = ref<string | null>(null);
  const persist = ref(false);
  const folders = ref<VersionFolder[]>([]);
  const membership = ref({ [UNFILED_FOLDER_ID]: [] as string[] } as Record<string, string[]>);
  const collapsed = ref({} as Record<string, boolean>);
  let timer: ReturnType<typeof setTimeout> | null = null;

  const layoutSnapshot = computed((): SongVersionLayout => ({
    songId: boundId.value ?? '',
    folders: folders.value,
    membership: membership.value,
  }));

  function clearTimer(): void {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
  }

  async function flush(): Promise<void> {
    clearTimer();
    if (!persist.value || !boundId.value || !window.mytunes) return;
    await window.mytunes.saveVersionLayout(toIpcPayload(layoutSnapshot.value));
  }

  function schedulePersist(): void {
    if (!persist.value || !boundId.value) return;
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, PERSIST_DELAY_MS);
  }

  function applyLayout(layout: SongVersionLayout): void {
    folders.value = layout.folders;
    membership.value = layout.membership;
  }

  function resync(generationIds: readonly string[]): void {
    const next = syncMembership(layoutSnapshot.value, generationIds);
    applyLayout(next);
  }

  async function load(songId: string): Promise<void> {
    clearTimer();
    boundId.value = songId;
    persist.value = true;
    if (!window.mytunes) {
      applyLayout(emptyVersionLayout(songId));
      return;
    }
    const loaded = await window.mytunes.loadVersionLayout(songId);
    if (boundId.value !== songId) return;
    applyLayout(loaded ?? emptyVersionLayout(songId));
  }

  function reset(songId: string): void {
    clearTimer();
    boundId.value = songId;
    persist.value = false;
    applyLayout(emptyVersionLayout(songId));
    collapsed.value = {};
  }

  function discard(): void {
    clearTimer();
    boundId.value = null;
    persist.value = false;
    applyLayout(emptyVersionLayout(''));
    collapsed.value = {};
  }

  async function commitSaved(songId: string): Promise<void> {
    boundId.value = songId;
    persist.value = true;
    await flush();
  }

  async function copyOnto(nextId: string): Promise<void> {
    const from = boundId.value;
    if (persist.value && from && from !== nextId) {
      await flush();
      if (window.mytunes) await window.mytunes.copyVersionLayout(from, nextId);
    }
    boundId.value = nextId;
    persist.value = true;
    await flush();
  }

  function addFolder(name: string): VersionFolder {
    const folder: VersionFolder = {
      id: crypto.randomUUID(),
      name: name.trim() || 'Folder',
    };
    folders.value = [...folders.value, folder];
    membership.value = { ...membership.value, [folder.id]: [] };
    schedulePersist();
    return folder;
  }

  function renameFolder(folderId: string, name: string): void {
    const trimmed = name.trim() || 'Folder';
    folders.value = folders.value.map((f) => (f.id === folderId ? { ...f, name: trimmed } : f));
    schedulePersist();
  }

  function removeFolder(folderId: string): void {
    const ids = membership.value[folderId] ?? [];
    const unfiled = [
      ...ids,
      ...(membership.value[UNFILED_FOLDER_ID] ?? []).filter((id) => !ids.includes(id)),
    ];
    const nextMembership: Record<string, string[]> = {
      ...membership.value,
      [UNFILED_FOLDER_ID]: unfiled,
    };
    delete nextMembership[folderId];
    folders.value = folders.value.filter((f) => f.id !== folderId);
    membership.value = nextMembership;
    const nextCollapsed: Record<string, boolean> = { ...collapsed.value };
    delete nextCollapsed[folderId];
    collapsed.value = nextCollapsed;
    schedulePersist();
  }

  function toggleCollapsed(folderId: string): void {
    collapsed.value = {
      ...collapsed.value,
      [folderId]: !collapsed.value[folderId],
    };
  }

  function move(generationId: string, targetFolderId: string, beforeId?: string | null): void {
    const next = moveGeneration(layoutSnapshot.value, generationId, targetFolderId, beforeId);
    applyLayout(next);
    schedulePersist();
  }

  /** Align membership with the current take list; persists only when something moves. */
  function syncGenerations(generationIds: readonly string[]): void {
    const before = JSON.stringify(membership.value);
    resync(generationIds);
    if (JSON.stringify(membership.value) !== before) schedulePersist();
  }

  return {
    boundId,
    folders,
    membership,
    collapsed,
    UNFILED_FOLDER_ID,
    load,
    reset,
    discard,
    flush,
    commitSaved,
    copyOnto,
    addFolder,
    renameFolder,
    removeFolder,
    toggleCollapsed,
    move,
    syncGenerations,
  };
});
