export const FIELD_HISTORY_CAP = 24;

export type FieldOrigin = 'edit' | 'assistant' | 'generate' | 'preset';

export interface FieldRevision {
  id: string;
  at: string;
  text: string;
  origin: FieldOrigin;
}

export interface SongFieldHistory {
  songId: string;
  fields: Record<string, FieldRevision[]>;
}

export const FIELD_NAME = 'name';
export const FIELD_GENRE = 'song.genre';
export const FIELD_MOOD = 'song.mood';
export const FIELD_SOUNDSCAPE = 'song.soundscape';
export const FIELD_PRODUCTION = 'song.productionQuality';
export const FIELD_DURATION = 'song.durationHint';
export const FIELD_STRUCTURE = 'song.structure';
export const FIELD_LYRICS = 'lyrics';
export const FIELD_COMPOSERS = 'rights.composers';
export const FIELD_LYRICISTS = 'rights.lyricists';
export const FIELD_HOLDER = 'rights.copyrightHolder';
export const FIELD_YEAR = 'rights.copyrightYear';
export const FIELD_LICENSE_PRIMARY = 'rights.licensePrimary';
export const FIELD_LICENSE_SECONDARY = 'rights.licenseSecondary';
export const FIELD_NOTICE = 'rights.notice';

export const VOICE_TEXT_FIELDS = ['name', 'style', 'delivery', 'notes'] as const;
export type VoiceTextField = (typeof VOICE_TEXT_FIELDS)[number];

export const FIELD_ORIGIN_LABEL: Record<FieldOrigin, string> = {
  edit: 'You',
  assistant: 'Assistant',
  generate: 'Generate',
  preset: 'Preset',
};

const ORIGINS = new Set<FieldOrigin>(['edit', 'assistant', 'generate', 'preset']);

export function fieldSlotNotes(slotId: string): string {
  return `slot.${slotId}.notes`;
}

export function fieldSlotKnob(slotId: string, key: string): string {
  return `slot.${slotId}.knob.${key}`;
}

export function fieldVoice(voiceId: string, key: VoiceTextField): string {
  return `voice.${voiceId}.${key}`;
}

export function fieldTimeline(segmentId: string, key: 'label' | 'direction'): string {
  return `timeline.${segmentId}.${key}`;
}

export function structureToFieldText(parts: readonly string[]): string {
  return parts.join(' -> ');
}

export function emptyFieldHistory(songId: string): SongFieldHistory {
  return { songId, fields: {} };
}

export function normalizeFieldHistory(raw: unknown, songId: string): SongFieldHistory {
  const fields: Record<string, FieldRevision[]> = {};
  if (!raw || typeof raw !== 'object') return { songId, fields };
  const source = (raw as { fields?: unknown }).fields;
  if (!source || typeof source !== 'object') return { songId, fields };
  for (const [key, value] of Object.entries(source)) {
    if (!key || !Array.isArray(value)) continue;
    const list: FieldRevision[] = [];
    for (const entry of value) {
      if (!entry || typeof entry !== 'object') continue;
      const rev = entry as Partial<FieldRevision>;
      if (
        typeof rev.text !== 'string' ||
        typeof rev.id !== 'string' ||
        typeof rev.at !== 'string'
      ) {
        continue;
      }
      if (!ORIGINS.has(rev.origin as FieldOrigin)) continue;
      list.push({
        id: rev.id,
        at: rev.at,
        text: rev.text,
        origin: rev.origin as FieldOrigin,
      });
      if (list.length >= FIELD_HISTORY_CAP) break;
    }
    if (list.length) fields[key] = list;
  }
  return { songId, fields };
}

/** Keep the previous text when a field actually changes. Newest entry stays first. */
export function pushFieldRevision(
  history: SongFieldHistory,
  field: string,
  previous: string,
  next: string,
  origin: FieldOrigin,
  now = new Date().toISOString(),
  id = crypto.randomUUID(),
): boolean {
  if (previous === next) return false;
  if (!previous.trim() && !next.trim()) return false;
  const list = history.fields[field] ?? [];
  if (list[0]?.text === previous) return false;
  history.fields[field] = [{ id, at: now, text: previous, origin }, ...list].slice(
    0,
    FIELD_HISTORY_CAP,
  );
  return true;
}

export function formatRevisionAge(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return iso;
  const sec = Math.max(0, Math.round((now - then) / 1000));
  if (sec < 45) return 'Just now';
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.round(hr / 24);
  if (day === 1) return 'Yesterday';
  if (day < 7) return `${day}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
