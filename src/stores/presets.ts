import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import {
  FIELD_DURATION,
  FIELD_GENRE,
  FIELD_MOOD,
  FIELD_PRODUCTION,
  FIELD_SOUNDSCAPE,
  FIELD_STRUCTURE,
  VOICE_TEXT_FIELDS,
  fieldSlotKnob,
  fieldSlotNotes,
  fieldTimeline,
  fieldVoice,
  structureToFieldText,
} from '@/models/fieldHistory';
import { toIpcPayload } from '@/models/ipc';
import type { BandSlotId } from '@/models/pattern';
import {
  isSlotPreset,
  isSongPreset,
  songPresetFromPatternSong,
  type SlotPreset,
  type SongPreset,
  type StudioPreset,
} from '@/models/presets';
import { useFieldHistoryStore } from '@/stores/fieldHistory';
import { usePatternStore } from '@/stores/pattern';

export const usePresetsStore = defineStore('presets', () => {
  const presets = ref<StudioPreset[]>([]);
  const busy = ref(false);
  const lastError = ref<string | null>(null);

  const songPresets = computed(() => presets.value.filter(isSongPreset));

  function slotPresets(slotId: BandSlotId): SlotPreset[] {
    return presets.value.filter((p): p is SlotPreset => isSlotPreset(p) && p.slotId === slotId);
  }

  async function refresh(): Promise<void> {
    if (!window.mytunes) {
      presets.value = [];
      return;
    }
    busy.value = true;
    lastError.value = null;
    try {
      presets.value = await window.mytunes.listPresets();
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      busy.value = false;
    }
  }

  async function saveSongPreset(name: string): Promise<SongPreset> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const pattern = usePatternStore().pattern;
    const preset: SongPreset = {
      id: crypto.randomUUID(),
      kind: 'song',
      name: name.trim(),
      song: songPresetFromPatternSong(pattern.song, pattern.compositionMode),
      updatedAt: new Date().toISOString(),
    };
    const saved = (await window.mytunes.savePreset(toIpcPayload(preset))) as SongPreset;
    await refresh();
    return saved;
  }

  async function saveSlotPreset(slotId: BandSlotId, name: string): Promise<SlotPreset> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    const pattern = usePatternStore().pattern;
    const slot = pattern.slots.find((s) => s.id === slotId);
    if (!slot) throw new Error(`Missing slot: ${slotId}`);
    const preset: SlotPreset = {
      id: crypto.randomUUID(),
      kind: 'slot',
      slotId,
      name: name.trim(),
      enabled: slot.enabled,
      knobs: { ...slot.knobs },
      notes: slot.notes,
      updatedAt: new Date().toISOString(),
      ...(slot.voices?.length ? { voices: structuredClone(toIpcPayload(slot.voices)) } : {}),
    };
    const saved = (await window.mytunes.savePreset(toIpcPayload(preset))) as SlotPreset;
    await refresh();
    return saved;
  }

  function applySongPreset(preset: SongPreset): void {
    const patternStore = usePatternStore();
    const history = useFieldHistoryStore();
    const song = patternStore.pattern.song;
    const next = preset.song;
    history.record(FIELD_GENRE, song.genre, next.genre, 'preset');
    history.record(FIELD_MOOD, song.mood, next.mood, 'preset');
    history.record(FIELD_DURATION, song.durationHint ?? '', next.durationHint ?? '', 'preset');
    history.record(FIELD_SOUNDSCAPE, song.soundscape ?? '', next.soundscape ?? '', 'preset');
    history.record(
      FIELD_PRODUCTION,
      song.productionQuality ?? '',
      next.productionQuality ?? '',
      'preset',
    );
    history.record(
      FIELD_STRUCTURE,
      structureToFieldText(song.structure),
      structureToFieldText(next.structure),
      'preset',
    );
    const prevTimeline = song.timeline ?? [];
    for (const segment of next.timeline ?? []) {
      const prev = prevTimeline.find((item) => item.id === segment.id);
      if (!prev) continue;
      history.record(fieldTimeline(segment.id, 'label'), prev.label, segment.label, 'preset');
      history.record(
        fieldTimeline(segment.id, 'direction'),
        prev.direction,
        segment.direction,
        'preset',
      );
    }
    Object.assign(song, {
      genre: preset.song.genre,
      mood: preset.song.mood,
      bpm: preset.song.bpm,
      timeSignature: preset.song.timeSignature,
      key: preset.song.key,
      energy: preset.song.energy,
      structure: [...preset.song.structure],
      durationHint: preset.song.durationHint,
      instrumental: preset.song.instrumental,
      language: preset.song.language,
      soundscape: preset.song.soundscape ?? '',
      productionQuality: preset.song.productionQuality ?? '',
      timeline: structuredClone(preset.song.timeline ?? []),
      auto: preset.song.auto ? { ...preset.song.auto } : {},
    });
    if (preset.song.compositionMode === 'timeline' || preset.song.compositionMode === 'sections') {
      patternStore.pattern.compositionMode = preset.song.compositionMode;
    }
  }

  function applySlotPreset(preset: SlotPreset): void {
    const patternStore = usePatternStore();
    const history = useFieldHistoryStore();
    const slot = patternStore.pattern.slots.find((s) => s.id === preset.slotId);
    if (!slot) return;
    history.record(fieldSlotNotes(preset.slotId), slot.notes, preset.notes, 'preset');
    if (preset.slotId !== 'vocals') {
      for (const [key, value] of Object.entries(preset.knobs)) {
        if (typeof value !== 'string') continue;
        const prev = slot.knobs[key];
        if (typeof prev !== 'string') continue;
        history.record(fieldSlotKnob(preset.slotId, key), prev, value, 'preset');
      }
    }
    if (preset.slotId === 'vocals' && preset.voices?.length && slot.voices) {
      for (const voice of preset.voices) {
        const prev = slot.voices.find((item) => item.id === voice.id);
        if (!prev) continue;
        for (const key of VOICE_TEXT_FIELDS) {
          history.record(fieldVoice(voice.id, key), prev[key], voice[key] ?? '', 'preset');
        }
      }
    }
    slot.enabled = preset.enabled;
    slot.knobs = { ...preset.knobs };
    slot.notes = preset.notes;
    if (preset.slotId === 'vocals') {
      patternStore.setVocalVoices(
        preset.voices?.length ? structuredClone(toIpcPayload(preset.voices)) : [],
      );
    }
  }

  async function removePreset(id: string): Promise<void> {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    await window.mytunes.deletePreset(id);
    await refresh();
  }

  return {
    presets,
    busy,
    lastError,
    songPresets,
    slotPresets,
    refresh,
    saveSongPreset,
    saveSlotPreset,
    applySongPreset,
    applySlotPreset,
    removePreset,
  };
});
