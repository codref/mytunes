import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import type { HardPatch, SoftPatch } from '@/models/assistant';
import { compilePrompt } from '@/models/compilePrompt';
import {
  FIELD_DURATION,
  FIELD_GENRE,
  FIELD_LYRICS,
  FIELD_MOOD,
  FIELD_NAME,
  FIELD_PRODUCTION,
  FIELD_SOUNDSCAPE,
  FIELD_STRUCTURE,
  VOICE_TEXT_FIELDS,
  fieldSlotKnob,
  fieldSlotNotes,
  fieldTimeline,
  fieldVoice,
  structureToFieldText,
  type FieldOrigin,
} from '@/models/fieldHistory';
import { toIpcPayload } from '@/models/ipc';
import {
  clampIntensity,
  createDefaultPattern,
  createLyricEffect,
  createTimelineSegment,
  createVocalVoice,
  ensureVocalVoices,
  getSlot,
  MAX_VOCAL_VOICES,
  normalizePattern,
  syncLeadVoiceFromKnobs,
  syncVocalKnobsFromLead,
  type BandSlotId,
  type LyricEffect,
  type LyriaMode,
  type Pattern,
  type TimelineSegment,
  type VocalVoice,
} from '@/models/pattern';
import { structureFromTimeline } from '@/models/timeline';
import { useFieldHistoryStore } from '@/stores/fieldHistory';

export const usePatternStore = defineStore('pattern', () => {
  const pattern = ref<Pattern>(createDefaultPattern());
  const compiledPrompt = ref('');
  const busy = ref(false);
  const lastError = ref<string | null>(null);
  const lastSoftPatches = ref<SoftPatch[]>([]);

  const mode = computed({
    get: () => pattern.value.lyriaMode,
    set: (v: LyriaMode) => {
      pattern.value.lyriaMode = v;
    },
  });

  const dynamicLyricComposition = computed({
    get: () => pattern.value.dynamicLyricComposition === true,
    set: (on: boolean) => {
      pattern.value.dynamicLyricComposition = on;
    },
  });

  function recompileLocal() {
    const next = compilePrompt(pattern.value);
    if (compiledPrompt.value !== next) compiledPrompt.value = next;
    // Avoid writing onto the deeply-watched pattern when unchanged —
    // that used to re-enter this watcher after normalize rebuilt timeline.
    if (pattern.value.compiledPrompt !== next) {
      pattern.value.compiledPrompt = next;
    }
  }

  watch(
    pattern,
    () => {
      recompileLocal();
    },
    { deep: true, immediate: true },
  );

  function setSlotEnabled(id: BandSlotId, enabled: boolean) {
    getSlot(pattern.value, id).enabled = enabled;
  }

  function setSlotKnob(id: BandSlotId, key: string, value: number | string | boolean) {
    const slot = getSlot(pattern.value, id);
    slot.knobs[key] = value;
    if (id === 'vocals') syncLeadVoiceFromKnobs(slot);
  }

  function setSlotNotes(id: BandSlotId, notes: string) {
    getSlot(pattern.value, id).notes = notes;
  }

  function setVocalVoices(voices: VocalVoice[]) {
    const slot = getSlot(pattern.value, 'vocals');
    slot.voices = voices.slice(0, MAX_VOCAL_VOICES);
    ensureVocalVoices(slot);
    syncVocalKnobsFromLead(slot);
  }

  function updateVocalVoice(voiceId: string, patch: Partial<VocalVoice>) {
    const slot = getSlot(pattern.value, 'vocals');
    ensureVocalVoices(slot);
    const voice = slot.voices?.find((v) => v.id === voiceId);
    if (!voice) return;
    Object.assign(voice, patch);
    syncVocalKnobsFromLead(slot);
  }

  function addVocalVoice(name?: string) {
    const slot = getSlot(pattern.value, 'vocals');
    ensureVocalVoices(slot);
    if (!slot.voices || slot.voices.length >= MAX_VOCAL_VOICES) return;
    const index = slot.voices.length + 1;
    slot.voices.push(
      createVocalVoice({
        name: name?.trim() || (index === 2 ? 'Harmony' : `Voice ${index}`),
      }),
    );
  }

  function addLyricEffect(name?: string) {
    const effect = createLyricEffect({ name: name?.trim() || 'Effect' });
    pattern.value.effects.push(effect);
    return effect;
  }

  function updateLyricEffect(id: string, patch: Partial<Pick<LyricEffect, 'name' | 'description'>>) {
    const effect = pattern.value.effects.find((item) => item.id === id);
    if (!effect) return;
    if (patch.name !== undefined) effect.name = patch.name;
    if (patch.description !== undefined) effect.description = patch.description;
  }

  function removeLyricEffect(id: string) {
    const index = pattern.value.effects.findIndex((item) => item.id === id);
    if (index >= 0) pattern.value.effects.splice(index, 1);
  }

  function removeVocalVoice(voiceId: string) {
    const slot = getSlot(pattern.value, 'vocals');
    if (!slot.voices || slot.voices.length <= 1) return;
    slot.voices = slot.voices.filter((v) => v.id !== voiceId);
    syncVocalKnobsFromLead(slot);
  }

  function loadPattern(next: Pattern) {
    // JSON clone: callers may pass Pinia/Vue proxies (structuredClone cannot).
    pattern.value = normalizePattern(JSON.parse(JSON.stringify(next)) as Pattern);
    recompileLocal();
  }

  async function loadSettingsDefaults() {
    if (!window.mytunes) return undefined;
    try {
      return await window.mytunes.getPatternDefaults();
    } catch {
      return undefined;
    }
  }

  async function bootstrapFromSettings() {
    const defaults = await loadSettingsDefaults();
    if (!defaults || !Object.keys(defaults).length) return;
    pattern.value = createDefaultPattern(
      { id: pattern.value.id, name: pattern.value.name },
      defaults,
    );
    recompileLocal();
  }

  async function resetPattern() {
    const defaults = await loadSettingsDefaults();
    pattern.value = createDefaultPattern(undefined, defaults);
    lastSoftPatches.value = [];
    recompileLocal();
  }

  function note(field: string, previous: string, next: string, origin: FieldOrigin): void {
    useFieldHistoryStore().record(field, previous, next, origin);
  }

  function applySoftPatch(patch: SoftPatch): void {
    const p = pattern.value;
    switch (patch.op) {
      case 'name':
        note(FIELD_NAME, p.name, String(patch.value), 'assistant');
        p.name = String(patch.value);
        break;
      case 'song.genre':
        note(FIELD_GENRE, p.song.genre, String(patch.value), 'assistant');
        p.song.genre = String(patch.value);
        break;
      case 'song.mood':
        note(FIELD_MOOD, p.song.mood, String(patch.value), 'assistant');
        p.song.mood = String(patch.value);
        break;
      case 'song.bpm':
        p.song.bpm = Number(patch.value);
        break;
      case 'song.timeSignature':
        p.song.timeSignature = String(patch.value);
        break;
      case 'song.key':
        p.song.key = String(patch.value);
        break;
      case 'song.energy':
        p.song.energy = Number(patch.value);
        break;
      case 'song.language':
        p.song.language = String(patch.value);
        break;
      case 'song.instrumental':
        p.song.instrumental = Boolean(patch.value);
        break;
      case 'song.durationHint':
        note(FIELD_DURATION, p.song.durationHint ?? '', String(patch.value), 'assistant');
        p.song.durationHint = String(patch.value);
        break;
      case 'song.soundscape':
        note(FIELD_SOUNDSCAPE, p.song.soundscape ?? '', String(patch.value), 'assistant');
        p.song.soundscape = String(patch.value);
        break;
      case 'song.productionQuality':
        note(FIELD_PRODUCTION, p.song.productionQuality ?? '', String(patch.value), 'assistant');
        p.song.productionQuality = String(patch.value);
        break;
      case 'slot.enabled':
        if (patch.slotId) setSlotEnabled(patch.slotId as BandSlotId, Boolean(patch.value));
        break;
      case 'slot.notes':
        if (patch.slotId) {
          const slot = getSlot(p, patch.slotId as BandSlotId);
          note(fieldSlotNotes(patch.slotId), slot.notes, String(patch.value), 'assistant');
          setSlotNotes(patch.slotId as BandSlotId, String(patch.value));
        }
        break;
      case 'slot.knob':
        if (patch.slotId && patch.knobKey) {
          const slot = getSlot(p, patch.slotId as BandSlotId);
          const prev = slot.knobs[patch.knobKey];
          const nextText = typeof patch.value === 'string' ? patch.value : null;
          if (typeof prev === 'string' && nextText !== null) {
            note(fieldSlotKnob(patch.slotId, patch.knobKey), prev, nextText, 'assistant');
          }
          if (
            nextText !== null &&
            patch.slotId === 'vocals' &&
            (patch.knobKey === 'style' || patch.knobKey === 'delivery') &&
            slot.voices?.[0]
          ) {
            const lead = slot.voices[0];
            const key = patch.knobKey;
            note(fieldVoice(lead.id, key), lead[key], nextText, 'assistant');
          }
          setSlotKnob(
            patch.slotId as BandSlotId,
            patch.knobKey,
            patch.value as number | string | boolean,
          );
        }
        break;
      case 'timeline.segment': {
        if (!patch.segmentId || !patch.value || typeof patch.value !== 'object') break;
        if (!p.song.timeline) p.song.timeline = [];
        const seg = p.song.timeline.find((s) => s.id === patch.segmentId);
        if (!seg) break;
        const nextSeg = patch.value as Partial<TimelineSegment>;
        if (typeof nextSeg.label === 'string') {
          note(fieldTimeline(seg.id, 'label'), seg.label, nextSeg.label, 'assistant');
        }
        if (typeof nextSeg.direction === 'string') {
          note(fieldTimeline(seg.id, 'direction'), seg.direction, nextSeg.direction, 'assistant');
        }
        Object.assign(seg, patch.value as Partial<TimelineSegment>);
        if ((patch.value as Partial<TimelineSegment>).intensity != null) {
          seg.intensity = clampIntensity(
            Number((patch.value as Partial<TimelineSegment>).intensity),
          );
        }
        break;
      }
      case 'voice': {
        if (!patch.voiceId || !patch.value || typeof patch.value !== 'object') break;
        const slot = getSlot(p, 'vocals');
        const voice = slot.voices?.find((v) => v.id === patch.voiceId);
        if (!voice) break;
        const nextVoice = patch.value as Partial<VocalVoice>;
        for (const key of VOICE_TEXT_FIELDS) {
          if (typeof nextVoice[key] === 'string') {
            note(fieldVoice(voice.id, key), voice[key], nextVoice[key], 'assistant');
          }
        }
        Object.assign(voice, patch.value as Partial<VocalVoice>);
        syncVocalKnobsFromLead(slot);
        break;
      }
      case 'voice.add': {
        if (!patch.value || typeof patch.value !== 'object') break;
        const slot = getSlot(p, 'vocals');
        ensureVocalVoices(slot);
        if (!slot.voices || slot.voices.length >= MAX_VOCAL_VOICES) break;
        const next = createVocalVoice(patch.value);
        if (slot.voices.some((v) => v.id === next.id)) break;
        slot.voices.push(next);
        break;
      }
      case 'voice.remove': {
        if (!patch.voiceId) break;
        const slot = getSlot(p, 'vocals');
        if (!slot.voices || slot.voices.length <= 1) break;
        slot.voices = slot.voices.filter((v) => v.id !== patch.voiceId);
        syncVocalKnobsFromLead(slot);
        break;
      }
      default:
        break;
    }
  }

  function applySoftPatches(patches: SoftPatch[]): void {
    for (const patch of patches) {
      applySoftPatch(patch);
    }
    lastSoftPatches.value = structuredClone(patches);
  }

  function undoLastSoftPatches(): boolean {
    const patches = lastSoftPatches.value;
    if (!patches.length) return false;
    for (const patch of [...patches].reverse()) {
      if (patch.op === 'voice.add' && patch.voiceId) {
        applySoftPatch({ ...patch, op: 'voice.remove', value: null });
        continue;
      }
      if (
        patch.op === 'voice.remove' &&
        patch.voiceId &&
        patch.previous &&
        typeof patch.previous === 'object'
      ) {
        applySoftPatch({
          ...patch,
          op: 'voice.add',
          value: patch.previous,
          voiceId: patch.voiceId,
        });
        continue;
      }
      if (patch.previous === undefined) continue;
      applySoftPatch({ ...patch, value: patch.previous });
    }
    lastSoftPatches.value = [];
    return true;
  }

  function applyHardPatch(patch: HardPatch): void {
    const p = pattern.value;
    if (patch.op === 'lyrics') {
      const next = String(patch.value);
      note(FIELD_LYRICS, p.lyrics.text, next, 'assistant');
      p.lyrics = { text: next, source: 'generated' };
    } else if (patch.op === 'structure') {
      const next = Array.isArray(patch.value)
        ? (patch.value as unknown[]).map((s) => String(s))
        : [];
      note(
        FIELD_STRUCTURE,
        structureToFieldText(p.song.structure),
        structureToFieldText(next),
        'assistant',
      );
      p.song.structure = next;
    } else if (patch.op === 'lyriaMode') {
      p.lyriaMode = patch.value === 'full' ? 'full' : 'clip';
    } else if (patch.op === 'compositionMode') {
      p.compositionMode = patch.value === 'timeline' ? 'timeline' : 'sections';
    } else if (patch.op === 'timeline') {
      const raw = Array.isArray(patch.value) ? (patch.value as Partial<TimelineSegment>[]) : [];
      const previous = p.song.timeline ?? [];
      for (const segment of raw) {
        if (typeof segment.id !== 'string' || !segment.id) continue;
        const prev = previous.find((item) => item.id === segment.id);
        if (!prev) continue;
        note(
          fieldTimeline(segment.id, 'label'),
          prev.label,
          String(segment.label ?? prev.label),
          'assistant',
        );
        note(
          fieldTimeline(segment.id, 'direction'),
          prev.direction,
          String(segment.direction ?? prev.direction),
          'assistant',
        );
      }
      const prevStructure = structureToFieldText(p.song.structure);
      p.song.timeline = raw.map((s) => {
        const partial: Partial<TimelineSegment> = {
          startSec: Number(s.startSec) || 0,
          endSec: Number(s.endSec) || 0,
          label: String(s.label ?? 'Section'),
          direction: String(s.direction ?? ''),
          intensity: clampIntensity(Number(s.intensity) || 3),
        };
        if (typeof s.id === 'string' && s.id) partial.id = s.id;
        return createTimelineSegment(partial);
      });
      p.compositionMode = 'timeline';
      const derived = structureFromTimeline(p.song.timeline);
      if (derived.length) {
        note(FIELD_STRUCTURE, prevStructure, structureToFieldText(derived), 'assistant');
        p.song.structure = derived;
      }
    }
  }

  async function refineWithFlash() {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    busy.value = true;
    lastError.value = null;
    try {
      const result = await window.mytunes.refinePrompt(toIpcPayload(pattern.value));
      compiledPrompt.value = result.compiledPrompt;
      pattern.value.compiledPrompt = result.compiledPrompt;
      return result;
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      busy.value = false;
    }
  }

  async function writeLyrics() {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    busy.value = true;
    lastError.value = null;
    try {
      const previous = pattern.value.lyrics.text;
      const result = await window.mytunes.writeLyrics(toIpcPayload(pattern.value));
      note(FIELD_LYRICS, previous, result.lyrics, 'generate');
      pattern.value.lyrics = { text: result.lyrics, source: 'generated' };
      return result;
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      busy.value = false;
    }
  }

  async function fixLyrics() {
    if (!window.mytunes) throw new Error('Electron bridge unavailable');
    busy.value = true;
    lastError.value = null;
    try {
      const previous = pattern.value.lyrics.text;
      const result = await window.mytunes.fixLyrics(toIpcPayload(pattern.value));
      note(FIELD_LYRICS, previous, result.lyrics, 'generate');
      pattern.value.lyrics = { text: result.lyrics, source: 'generated' };
      return result;
    } catch (e) {
      lastError.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      busy.value = false;
    }
  }

  return {
    pattern,
    compiledPrompt,
    busy,
    lastError,
    lastSoftPatches,
    mode,
    dynamicLyricComposition,
    recompileLocal,
    setSlotEnabled,
    setSlotKnob,
    setSlotNotes,
    setVocalVoices,
    updateVocalVoice,
    addVocalVoice,
    removeVocalVoice,
    addLyricEffect,
    updateLyricEffect,
    removeLyricEffect,
    loadPattern,
    bootstrapFromSettings,
    resetPattern,
    applySoftPatches,
    undoLastSoftPatches,
    applyHardPatch,
    refineWithFlash,
    writeLyrics,
    fixLyrics,
  };
});
