import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { renderMasterWav } from '@/audio/renderMasterWav';
import { patternFromGeneration, type GenerationRecord } from '@/models/generation';
import { toIpcPayload } from '@/models/ipc';
import { cleanReturnedLyrics } from '@/models/lyriaTranscript';
import { hashChain, normalizeMaster, type MasterState } from '@/models/masterRack';
import type { Pattern } from '@/models/pattern';
import { createSong, type Song } from '@/models/song';
import { useFieldHistoryStore } from '@/stores/fieldHistory';
import { usePatternStore } from '@/stores/pattern';
import { useVersionLayoutStore } from '@/stores/versionLayout';

function stablePatternJson(pattern: Pattern): string {
  return JSON.stringify(pattern);
}

export const useLibraryStore = defineStore('library', () => {
  const generations = ref<GenerationRecord[]>([]);
  const songs = ref<Song[]>([]);
  const activeSong = ref<Song | null>(null);
  const savedBaseline = ref<string | null>(null);
  const currentGeneration = ref<GenerationRecord | null>(null);
  const generating = ref(false);
  const recallWarning = ref<string | null>(null);
  let masterSaveTimer: ReturnType<typeof setTimeout> | null = null;
  let masterSaveRev = 0;
  let masterSaveJob: { id: string; master: MasterState | null; rev: number } | null = null;

  const songGenerations = computed(() => {
    const songId = activeSong.value?.id;
    if (!songId) return generations.value;
    return generations.value.filter(
      (g) => g.songId === songId || (!g.songId && g.patternId === songId),
    );
  });

  const isDirty = computed(() => {
    if (!savedBaseline.value) return false;
    const patternStore = usePatternStore();
    return stablePatternJson(patternStore.pattern) !== savedBaseline.value;
  });

  function markClean(pattern: Pattern): void {
    savedBaseline.value = stablePatternJson(pattern);
  }

  async function refreshSongs(): Promise<void> {
    if (!window.mytunes) return;
    songs.value = await window.mytunes.listSongs();
  }

  async function refreshGenerations(songId?: string | null): Promise<void> {
    if (!window.mytunes) return;
    generations.value = await window.mytunes.listGenerations(songId ? { songId } : undefined);
  }

  async function refresh(): Promise<void> {
    if (!window.mytunes) return;
    await Promise.all([refreshSongs(), refreshGenerations(activeSong.value?.id)]);
  }

  async function applySong(song: Song, opts?: { restoreGeneration?: boolean }): Promise<void> {
    const patternStore = usePatternStore();
    const history = useFieldHistoryStore();
    const versions = useVersionLayoutStore();
    await Promise.all([history.flush(), versions.flush()]);
    activeSong.value = song;
    patternStore.loadPattern(toIpcPayload(song.pattern));
    markClean(song.pattern);
    await refreshGenerations(song.id);
    await Promise.all([history.load(song.id), versions.load(song.id)]);
    versions.syncGenerations(songGenerations.value.map((g) => g.id));
    recallWarning.value = null;

    if (opts?.restoreGeneration === false) {
      currentGeneration.value = null;
      return;
    }

    const activeId = song.activeGenerationId;
    if (activeId) {
      const found =
        songGenerations.value.find((g) => g.id === activeId) ||
        generations.value.find((g) => g.id === activeId) ||
        null;
      currentGeneration.value = found;
    } else {
      currentGeneration.value = songGenerations.value[0] ?? null;
    }
  }

  async function openSong(id: string): Promise<Song | null> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const song = await window.mytunes.loadSong(id);
    if (!song) return null;
    await applySong(song);
    return song;
  }

  async function saveSong(name?: string): Promise<Song> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const patternStore = usePatternStore();
    const pattern = structuredClone(toIpcPayload(patternStore.pattern));
    if (name?.trim()) {
      pattern.name = name.trim();
      patternStore.pattern.name = pattern.name;
    }

    let song: Song;
    if (activeSong.value) {
      song = {
        ...activeSong.value,
        name: pattern.name,
        pattern,
      };
      const genId = currentGeneration.value?.id ?? activeSong.value.activeGenerationId;
      if (genId) song.activeGenerationId = genId;
      else delete song.activeGenerationId;
    } else {
      const partial: Partial<Song> = {
        id: pattern.id,
        name: pattern.name,
      };
      if (currentGeneration.value?.id) {
        partial.activeGenerationId = currentGeneration.value.id;
      }
      song = createSong(pattern, partial);
    }

    const saved = await window.mytunes.saveSong(toIpcPayload(song));
    activeSong.value = saved;
    markClean(saved.pattern);
    await Promise.all([
      useFieldHistoryStore().commitSaved(saved.id),
      useVersionLayoutStore().commitSaved(saved.id),
    ]);
    await refreshSongs();
    return saved;
  }

  async function saveSongAs(name: string): Promise<Song> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const patternStore = usePatternStore();
    const previousId = activeSong.value?.id ?? null;
    const pattern = structuredClone(toIpcPayload(patternStore.pattern));
    pattern.id = crypto.randomUUID();
    pattern.name = name.trim() || 'Untitled Song';
    patternStore.loadPattern(pattern);

    const song = createSong(pattern, {
      id: pattern.id,
      name: pattern.name,
    });
    let saved = await window.mytunes.saveSong(toIpcPayload(song));
    if (previousId) {
      const withCover = await window.mytunes.copySongCover(previousId, saved.id);
      if (withCover) saved = withCover;
    }
    activeSong.value = saved;
    currentGeneration.value = null;
    markClean(saved.pattern);
    await Promise.all([
      useFieldHistoryStore().copyOnto(saved.id),
      useVersionLayoutStore().copyOnto(saved.id),
    ]);
    await refresh();
    return saved;
  }

  async function setSongCover(jpegBase64: string): Promise<Song> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    let songId = activeSong.value?.id;
    if (!songId) {
      const saved = await saveSong();
      songId = saved.id;
    }
    const updated = await window.mytunes.setSongCover(songId, jpegBase64);
    activeSong.value = updated;
    await refreshSongs();
    return updated;
  }

  async function clearSongCover(): Promise<Song | null> {
    if (!window.mytunes || !activeSong.value) return null;
    const updated = await window.mytunes.clearSongCover(activeSong.value.id);
    activeSong.value = updated;
    await refreshSongs();
    return updated;
  }

  async function newSong(): Promise<void> {
    const patternStore = usePatternStore();
    const history = useFieldHistoryStore();
    const versions = useVersionLayoutStore();
    await Promise.all([history.flush(), versions.flush()]);
    await patternStore.resetPattern();
    history.reset(patternStore.pattern.id);
    versions.reset(patternStore.pattern.id);
    activeSong.value = null;
    currentGeneration.value = null;
    recallWarning.value = null;
    generations.value = [];
    markClean(patternStore.pattern);
    if (window.mytunes) {
      await window.mytunes.setSession({ lastSongId: null });
    }
  }

  async function deleteActiveSong(): Promise<void> {
    if (!activeSong.value || !window.mytunes) return;
    await deleteSong(activeSong.value.id);
  }

  async function deleteSong(id: string): Promise<void> {
    if (!window.mytunes || !id) return;
    const wasActive = activeSong.value?.id === id;
    if (wasActive) {
      useFieldHistoryStore().discard();
      useVersionLayoutStore().discard();
    }
    await window.mytunes.deleteSong(id);
    if (wasActive) {
      await newSong();
    }
    await refreshSongs();
  }

  function applyGenerationUpdate(updated: GenerationRecord): void {
    const idx = generations.value.findIndex((g) => g.id === updated.id);
    if (idx >= 0) {
      generations.value[idx] = updated;
    } else {
      generations.value.unshift(updated);
    }
    if (currentGeneration.value?.id === updated.id) {
      currentGeneration.value = updated;
    }
  }

  async function freezeGeneration(id: string): Promise<GenerationRecord> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const updated = await window.mytunes.setGenerationFrozen(id, true);
    applyGenerationUpdate(updated);
    return updated;
  }

  async function unfreezeGeneration(id: string): Promise<GenerationRecord> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const updated = await window.mytunes.setGenerationFrozen(id, false);
    applyGenerationUpdate(updated);
    return updated;
  }

  function auditionGeneration(g: GenerationRecord): void {
    currentGeneration.value = generations.value.find((item) => item.id === g.id) ?? g;
  }

  function stageMaster(id: string, master: MasterState): void {
    const gen = generations.value.find((item) => item.id === id);
    if (!gen) return;
    // Persist in the background. The live preview ref is what the player hears,
    // so a knob drag does not re-render the library on every pixel.
    const snapshot = normalizeMaster(master);
    const rev = ++masterSaveRev;
    masterSaveJob = { id, master: snapshot, rev };
    if (masterSaveTimer) clearTimeout(masterSaveTimer);
    masterSaveTimer = setTimeout(() => {
      void flushMasterSave();
    }, 400);
  }

  async function flushMasterSave(): Promise<void> {
    if (masterSaveTimer) {
      clearTimeout(masterSaveTimer);
      masterSaveTimer = null;
    }
    const job = masterSaveJob;
    if (!job || !window.mytunes) return;
    masterSaveJob = null;
    const updated = await window.mytunes.patchGeneration(job.id, { master: job.master });
    if (!updated || job.rev !== masterSaveRev) return;
    applyGenerationUpdate(updated);
  }

  async function renderGenerationMaster(id: string): Promise<GenerationRecord> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    await flushMasterSave();
    const gen = generations.value.find((item) => item.id === id);
    if (!gen) throw new Error('Generation not found');
    const master = normalizeMaster(gen.master);
    if (!master || !master.chain.some((mod) => mod.enabled)) {
      throw new Error('Add an active module before rendering');
    }
    const url = gen.audioFileUrl || gen.audioPath;
    if (!url) throw new Error('Audio file missing for this version');
    const wav = await renderMasterWav(url, master.chain);
    const rev = masterSaveRev;
    const updated = await window.mytunes.renderMaster(id, wav, hashChain(master.chain));
    if (rev !== masterSaveRev) {
      const local = generations.value.find((item) => item.id === id);
      if (local?.master && updated.master?.renderedHash) {
        const master: MasterState = {
          ...local.master,
          renderedHash: updated.master.renderedHash,
        };
        if (updated.master.renderedAt) master.renderedAt = updated.master.renderedAt;
        applyGenerationUpdate({ ...local, master });
      }
    } else {
      applyGenerationUpdate(updated);
    }
    return updated;
  }

  async function updateGenerationNotes(id: string, notes: string): Promise<void> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const updated = await window.mytunes.patchGeneration(id, { userNotes: notes });
    if (!updated) throw new Error('Generation not found');
    applyGenerationUpdate(updated);
  }

  async function forkFromGeneration(g: GenerationRecord, name: string): Promise<Song> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const result = await window.mytunes.forkGeneration(g.id, name);
    await applySong(result.song);
    await refreshSongs();
    return result.song;
  }

  async function recallGeneration(g: GenerationRecord): Promise<void> {
    const patternStore = usePatternStore();
    const snapshot = patternFromGeneration(g);
    recallWarning.value = null;

    if (snapshot) {
      patternStore.loadPattern(snapshot);
      if (activeSong.value) {
        activeSong.value = {
          ...activeSong.value,
          pattern: toIpcPayload(snapshot),
          name: snapshot.name,
          activeGenerationId: g.id,
        };
        markClean(snapshot);
      }
    } else {
      // Legacy generation: restore what we can
      patternStore.pattern.compiledPrompt = g.compiledPrompt;
      patternStore.compiledPrompt = g.compiledPrompt;
      patternStore.pattern.lyriaMode = g.mode;
      if (g.lyricsText?.trim()) {
        patternStore.pattern.lyrics = {
          text: cleanReturnedLyrics(g.lyricsText),
          source: 'generated',
        };
      }
      recallWarning.value =
        'This version was saved before knobs were snapshotted — audio + prompt restored; knobs may be incomplete.';
    }

    currentGeneration.value = g;

    if (activeSong.value && window.mytunes) {
      const song: Song = {
        ...activeSong.value,
        activeGenerationId: g.id,
        pattern: toIpcPayload(patternStore.pattern),
        name: patternStore.pattern.name,
      };
      const saved = await window.mytunes.saveSong(toIpcPayload(song));
      activeSong.value = saved;
      if (snapshot) markClean(saved.pattern);
    }
  }

  async function generateMusic(payload: {
    pattern: Pattern;
    compiledPrompt: string;
    mode: 'clip' | 'full';
    model?: string;
    force?: boolean;
  }) {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    generating.value = true;
    try {
      const result = await window.mytunes.generateMusic(
        toIpcPayload({
          ...payload,
          songId: activeSong.value?.id ?? null,
        }),
      );
      activeSong.value = result.song;
      currentGeneration.value = result.generation;
      markClean(result.song.pattern);
      await Promise.all([
        useFieldHistoryStore().commitSaved(result.song.id),
        useVersionLayoutStore().commitSaved(result.song.id),
      ]);
      recallWarning.value = null;
      await refresh();
      useVersionLayoutStore().syncGenerations(songGenerations.value.map((g) => g.id));
      return result;
    } finally {
      generating.value = false;
    }
  }

  async function restoreSession(): Promise<boolean> {
    if (!window.mytunes) return false;
    const session = await window.mytunes.getSession();
    if (!session.lastSongId) return false;
    const song = await window.mytunes.loadSong(session.lastSongId);
    if (!song) return false;
    await applySong(song);
    return true;
  }

  async function exportTune(): Promise<{ path: string; generationCount: number } | null> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    if (isDirty.value || !activeSong.value) {
      await saveSong();
    }
    const songId = activeSong.value?.id;
    if (!songId) throw new Error('Save the song before exporting a .tune archive');
    const result = await window.mytunes.exportTune(songId);
    if (result.canceled) return null;
    await window.mytunes.revealInFolder(result.path);
    return { path: result.path, generationCount: result.generationCount };
  }

  /** Export one history take (pattern snapshot + that take’s audio) as .tune. */
  async function exportTuneGeneration(
    generationId: string,
  ): Promise<{ path: string; generationCount: number } | null> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const result = await window.mytunes.exportTuneGeneration(generationId);
    if (result.canceled) return null;
    await window.mytunes.revealInFolder(result.path);
    return { path: result.path, generationCount: result.generationCount };
  }

  async function importTune(): Promise<Song | null> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const result = await window.mytunes.importTune();
    if (result.canceled) return null;
    await applySong(result.song);
    await refreshSongs();
    return result.song;
  }

  return {
    generations,
    songGenerations,
    songs,
    activeSong,
    currentGeneration,
    generating,
    isDirty,
    recallWarning,
    refresh,
    refreshSongs,
    openSong,
    saveSong,
    saveSongAs,
    setSongCover,
    clearSongCover,
    newSong,
    deleteActiveSong,
    deleteSong,
    freezeGeneration,
    unfreezeGeneration,
    recallGeneration,
    auditionGeneration,
    stageMaster,
    flushMasterSave,
    renderGenerationMaster,
    updateGenerationNotes,
    forkFromGeneration,
    generateMusic,
    restoreSession,
    exportTune,
    exportTuneGeneration,
    importTune,
    markClean,
  };
});
