import { ref } from 'vue';
import { defineStore } from 'pinia';
import {
  pushFieldRevision,
  type FieldOrigin,
  type FieldRevision,
  type SongFieldHistory,
} from '@/models/fieldHistory';
import { toIpcPayload } from '@/models/ipc';

const PERSIST_DELAY_MS = 300;

export const useFieldHistoryStore = defineStore('fieldHistory', () => {
  const boundId = ref<string | null>(null);
  const persist = ref(false);
  const fields = ref<Record<string, FieldRevision[]>>({});
  let timer: ReturnType<typeof setTimeout> | null = null;

  function revisionsFor(field: string): FieldRevision[] {
    return fields.value[field] ?? [];
  }

  function clearTimer(): void {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
  }

  async function flush(): Promise<void> {
    clearTimer();
    if (!persist.value || !boundId.value || !window.mytunes) return;
    const payload: SongFieldHistory = {
      songId: boundId.value,
      fields: fields.value,
    };
    await window.mytunes.saveFieldHistory(toIpcPayload(payload));
  }

  function schedulePersist(): void {
    if (!persist.value || !boundId.value) return;
    clearTimer();
    timer = setTimeout(() => {
      timer = null;
      void flush();
    }, PERSIST_DELAY_MS);
  }

  function record(field: string, previous: string, next: string, origin: FieldOrigin): boolean {
    const history: SongFieldHistory = {
      songId: boundId.value ?? '',
      fields: { ...fields.value, [field]: [...(fields.value[field] ?? [])] },
    };
    const changed = pushFieldRevision(history, field, previous, next, origin);
    if (!changed) return false;
    fields.value = history.fields;
    schedulePersist();
    return true;
  }

  async function load(songId: string): Promise<void> {
    clearTimer();
    boundId.value = songId;
    persist.value = true;
    if (!window.mytunes) {
      fields.value = {};
      return;
    }
    const loaded = await window.mytunes.loadFieldHistory(songId);
    if (boundId.value !== songId) return;
    fields.value = loaded?.fields ?? {};
  }

  function reset(songId: string): void {
    clearTimer();
    boundId.value = songId;
    persist.value = false;
    fields.value = {};
  }

  /** Drop the in-memory log without writing it. Used before deleting a song. */
  function discard(): void {
    clearTimer();
    boundId.value = null;
    persist.value = false;
    fields.value = {};
  }

  async function commitSaved(songId: string): Promise<void> {
    boundId.value = songId;
    persist.value = true;
    await flush();
  }

  /** Point the current log at a new song id (Save as). */
  async function copyOnto(nextId: string): Promise<void> {
    const from = boundId.value;
    if (persist.value && from && from !== nextId) {
      await flush();
      if (window.mytunes) await window.mytunes.copyFieldHistory(from, nextId);
    }
    boundId.value = nextId;
    persist.value = true;
    await flush();
  }

  return {
    fields,
    revisionsFor,
    record,
    load,
    reset,
    discard,
    flush,
    commitSaved,
    copyOnto,
  };
});
