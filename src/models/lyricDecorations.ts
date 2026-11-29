import type { JSONContent } from '@tiptap/core';
import { BAND_SLOT_IDS, type BandSlot, type BandSlotId, type Pattern, type VocalVoice } from './pattern';

export const DECORATION_TYPES = ['singer', 'pace', 'instrument', 'key', 'intensity', 'effect'] as const;

export const NEW_EFFECT_COMMAND = 'effect:new';

export type DecorationType = (typeof DECORATION_TYPES)[number];

/** Empty ref is a legacy snapshot. `song` is the song tab. A voice or slot id points at that part. */
export const SONG_SOURCE = 'song';

export interface SingerDecoration {
  type: 'singer';
  ref: string;
  name: string;
  gender: string;
  range: string;
  timbre: string;
  delivery: string;
  language: string;
  /** What this voice does at this spot in the sheet. */
  notes: string;
  /**
   * How this voice sings with the singer beside it.
   * Local to this chip. Empty means no extra relationship.
   */
  together: string;
}

export interface PaceDecoration {
  type: 'pace';
  ref: string;
  bpm: string;
  meter: string;
  /** How this moment feels. The tempo itself lives on the song. */
  feel: string;
}

export interface InstrumentDecoration {
  type: 'instrument';
  ref: string;
  name: string;
  /** What this instrument does at this spot in the sheet. */
  detail: string;
}

export interface KeyDecoration {
  type: 'key';
  ref: string;
  value: string;
}

export interface IntensityDecoration {
  type: 'intensity';
  ref: string;
  value: string;
}

export interface EffectDecoration {
  type: 'effect';
  ref: string;
  name: string;
  description: string;
}

export type LyricDecoration =
  | SingerDecoration
  | PaceDecoration
  | InstrumentDecoration
  | KeyDecoration
  | IntensityDecoration
  | EffectDecoration;

export type LyricSegment =
  { kind: 'text'; text: string } | { kind: 'decoration'; decoration: LyricDecoration };

export interface DecorationCommand {
  id: string;
  type: DecorationType;
  ref: string;
  label: string;
  hint: string;
  group: string;
}

const SLOT_LABEL: Record<BandSlotId, string> = {
  vocals: 'Vocals',
  drums: 'Drums',
  bass: 'Bass',
  guitars: 'Guitars',
  keys: 'Keys',
  other: 'Other',
};

const TOKEN_SOURCE = '\\{\\{(singer|pace|instrument|key|intensity|effect)\\|([^{}]*)\\}\\}';

function tokenRe(): RegExp {
  return new RegExp(TOKEN_SOURCE, 'g');
}

const FIELD_ORDER: Record<DecorationType, string[]> = {
  singer: ['ref', 'name', 'gender', 'range', 'timbre', 'delivery', 'language', 'notes', 'together'],
  pace: ['ref', 'bpm', 'meter', 'feel'],
  instrument: ['ref', 'name', 'detail'],
  key: ['ref', 'value'],
  intensity: ['ref', 'value'],
  effect: ['ref', 'name', 'description'],
};

/** Keep token grammar free of braces, pipes, and equals. */
export function encodeDecorationValue(raw: string): string {
  return raw
    .replace(/[{}|=\n\r]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseFields(body: string): Record<string, string> {
  const fields: Record<string, string> = {};
  if (!body) return fields;
  for (const part of body.split('|')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    if (!key) continue;
    fields[key] = part.slice(eq + 1).trim();
  }
  return fields;
}

function field(fields: Record<string, string>, key: string): string {
  return fields[key] ?? '';
}

export function decorationFromFields(
  type: string,
  fields: Record<string, string>,
): LyricDecoration | null {
  switch (type) {
    case 'singer':
      return {
        type: 'singer',
        ref: field(fields, 'ref'),
        name: field(fields, 'name'),
        gender: field(fields, 'gender'),
        range: field(fields, 'range'),
        timbre: field(fields, 'timbre'),
        delivery: field(fields, 'delivery'),
        language: field(fields, 'language'),
        notes: field(fields, 'notes'),
        together: field(fields, 'together'),
      };
    case 'pace':
      return {
        type: 'pace',
        ref: field(fields, 'ref'),
        bpm: field(fields, 'bpm'),
        meter: field(fields, 'meter'),
        feel: field(fields, 'feel'),
      };
    case 'instrument':
      return {
        type: 'instrument',
        ref: field(fields, 'ref'),
        name: field(fields, 'name'),
        detail: field(fields, 'detail'),
      };
    case 'key':
      return { type: 'key', ref: field(fields, 'ref'), value: field(fields, 'value') };
    case 'intensity':
      return {
        type: 'intensity',
        ref: field(fields, 'ref'),
        value: clampIntensityText(field(fields, 'value') || '5'),
      };
    case 'effect':
      return {
        type: 'effect',
        ref: field(fields, 'ref'),
        name: field(fields, 'name'),
        description: field(fields, 'description'),
      };
    default:
      return null;
  }
}

export function clampIntensityText(raw: string): string {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return '5';
  return String(Math.min(10, Math.max(1, n)));
}

export function decorationToToken(decoration: LyricDecoration): string {
  const keys = FIELD_ORDER[decoration.type];
  const body = keys
    .map((key) => {
      const record = decoration as unknown as Record<string, string>;
      const value = encodeDecorationValue(String(record[key] ?? ''));
      return `${key}=${value}`;
    })
    .join('|');
  return `{{${decoration.type}|${body}}}`;
}

export function decorationLabel(decoration: LyricDecoration): string {
  switch (decoration.type) {
    case 'singer': {
      const name = decoration.name.trim() || 'Singer';
      const voice = [decoration.timbre.trim(), decoration.range.trim()].filter(Boolean).join(' ');
      const base = voice ? `${name} · ${voice}` : name;
      const together = decoration.together.trim();
      return together ? `${base} · ${together}` : base;
    }
    case 'pace': {
      const bpm = decoration.bpm.trim();
      const meter = decoration.meter.trim();
      if (bpm && meter) return `${bpm} · ${meter}`;
      return bpm || meter || 'Pace';
    }
    case 'instrument':
      return decoration.name.trim() || 'Instrument';
    case 'key':
      return decoration.value.trim() || 'Key';
    case 'intensity':
      return `Intensity ${decoration.value || '5'}`;
    case 'effect':
      return decoration.name.trim() || 'Effect';
  }
}

/** Prose line Lyria reads where the chip was dropped. */
export function decorationToProse(decoration: LyricDecoration, pattern?: Pattern): string {
  if (decoration.type === 'instrument' && pattern && isInstrumentSlot(decoration.ref)) {
    const slot = findSlot(pattern, decoration.ref);
    if (slot) return instrumentProse(slot, decoration.detail);
  }
  switch (decoration.type) {
    case 'singer':
      return singerProse(decoration);
    case 'pace': {
      const bpm = decoration.bpm.trim();
      const meter = decoration.meter.trim();
      const feel = decoration.feel.trim();
      const tempo = [bpm ? `${bpm} BPM` : '', meter ? `in ${meter}` : ''].filter(Boolean).join(' ');
      const tail = [tempo, feel].filter(Boolean).join(', ');
      return `Tempo and rhythm: ${tail || 'as written'}.`;
    }
    case 'instrument': {
      const name = decoration.name.trim() || 'instrument';
      const detail = decoration.detail.trim();
      return detail ? `Instrument: ${name}, ${detail}.` : `Instrument: ${name}.`;
    }
    case 'key':
      return `Key: ${decoration.value.trim() || 'unspecified'}.`;
    case 'intensity':
      return `Intensity: ${clampIntensityText(decoration.value)}/10.`;
    case 'effect':
      return effectProse(decoration.name, decoration.description);
  }
}

function singerDetail(decoration: SingerDecoration): string {
  const timbre = decoration.timbre.trim();
  const range = decoration.range.trim();
  const voice = timbre
    ? [timbre, range].filter(Boolean).join(' ')
    : range
      ? `${range} range`
      : '';
  const bits = [
    decoration.gender.trim(),
    voice,
    decoration.delivery.trim() ? `${decoration.delivery.trim()} delivery` : '',
    decoration.language.trim() ? `in ${decoration.language.trim()}` : '',
  ].filter(Boolean);
  const who = decoration.name.trim() || 'Singer';
  return bits.length ? `${who}, ${bits.join(', ')}` : who;
}

function singerProse(decoration: SingerDecoration): string {
  const notes = decoration.notes.trim();
  const sentence = notes ? `${notes.charAt(0).toUpperCase()}${notes.slice(1)}` : '';
  const period = sentence && !/[.!?]$/.test(sentence) ? `${sentence}.` : sentence;
  const line = period ? `Singer: ${singerDetail(decoration)}. ${period}` : `Singer: ${singerDetail(decoration)}.`;
  const together = cleanModifier(decoration.together);
  if (!together) return line;
  return `${line} With another singer beside them: ${together}.`;
}

const ENSEMBLE_COUNT = ['', '', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];

/** Side-by-side singers are one event, so Lyria does not give the passage to a single voice. */
function ensembleProse(singers: SingerDecoration[]): string {
  const count = ENSEMBLE_COUNT[singers.length] ?? String(singers.length);
  const modifier = singers.map((singer) => cleanModifier(singer.together)).find(Boolean);
  const how = modifier ? ` (${modifier})` : '';
  const people = singers.map((singer) => {
    const notes = singer.notes.trim().replace(/[.!?]+$/g, '').trim();
    const detail = singerDetail(singer);
    return notes ? `${detail} (${notes})` : detail;
  });
  const list =
    people.length === 2
      ? `${people[0]} and ${people[1]}`
      : `${people.slice(0, -1).join('; ')}; and ${people[people.length - 1]}`;
  return `${count} singers at once${how}: ${list}.`;
}

function cleanModifier(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().replace(/[.!?]+$/g, '').trim();
}

function effectProse(name: string, description: string): string {
  const title = name.trim() || 'Effect';
  const body = description.replace(/\s+/g, ' ').trim();
  if (!body) return `Effect: ${title}.`;
  const lead = `${body.charAt(0).toUpperCase()}${body.slice(1)}`;
  const sentence = /[.!?]$/.test(lead) ? lead : `${lead}.`;
  return `Effect: ${title}. ${sentence}`;
}

export function parseLyricLine(line: string): LyricSegment[] {
  const segments: LyricSegment[] = [];
  let last = 0;
  for (const match of line.matchAll(tokenRe())) {
    const index = match.index ?? 0;
    if (index > last) segments.push({ kind: 'text', text: line.slice(last, index) });
    const decoration = decorationFromFields(match[1] ?? '', parseFields(match[2] ?? ''));
    if (decoration) segments.push({ kind: 'decoration', decoration });
    else segments.push({ kind: 'text', text: match[0] });
    last = index + match[0].length;
  }
  if (last < line.length || segments.length === 0) {
    const rest = line.slice(last);
    if (rest || segments.length === 0) segments.push({ kind: 'text', text: rest });
  }
  return segments;
}

export function serializeLyricLines(lines: LyricSegment[][]): string {
  return lines
    .map((line) =>
      line
        .map((segment) =>
          segment.kind === 'text' ? segment.text : decorationToToken(segment.decoration),
        )
        .join(''),
    )
    .join('\n');
}

/** Replace chips with prose, leaving sung lines and section tags where they are. */
export function expandLyricDecorations(text: string, pattern?: Pattern): string {
  return text
    .split('\n')
    .map((line) => expandLyricLine(line, pattern))
    .join('\n');
}

function expandLyricLine(line: string, pattern?: Pattern): string {
  const segments = parseLyricLine(line).map((segment) => {
    if (segment.kind !== 'decoration' || !pattern) return segment;
    return { kind: 'decoration' as const, decoration: resolveDecoration(segment.decoration, pattern) };
  });
  let out = '';
  for (let index = 0; index < segments.length; ) {
    const segment = segments[index];
    if (!segment) break;
    if (segment.kind === 'decoration' && segment.decoration.type === 'singer') {
      const singers: SingerDecoration[] = [segment.decoration];
      let cursor = index + 1;
      while (cursor < segments.length) {
        const gap = segments[cursor];
        if (gap?.kind === 'decoration' && gap.decoration.type === 'singer') {
          singers.push(gap.decoration);
          cursor += 1;
          continue;
        }
        const next = segments[cursor + 1];
        if (
          gap?.kind === 'text' &&
          next?.kind === 'decoration' &&
          next.decoration.type === 'singer' &&
          isSingerGap(gap.text)
        ) {
          singers.push(next.decoration);
          cursor += 2;
          continue;
        }
        break;
      }
      out += singers.length > 1 ? ensembleProse(singers) : decorationToProse(singers[0]!);
      index = cursor;
      continue;
    }
    out += segment.kind === 'text' ? segment.text : decorationToProse(segment.decoration, pattern);
    index += 1;
  }
  return out;
}

/** Whitespace or a joiner such as "," or "and" — not sung words. */
function isSingerGap(text: string): boolean {
  return /^(?:\s*|[\s,+/&]+|\s*and\s*)$/i.test(text);
}

/** Drop chip tokens so overlap checks score sung words. */
export function stripLyricDecorations(text: string): string {
  return text.replace(tokenRe(), ' ');
}

export function filterDecorationCommands(
  commands: DecorationCommand[],
  query: string,
): DecorationCommand[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return commands;
  return commands.filter(
    (command) =>
      command.label.toLowerCase().includes(needle) ||
      command.hint.toLowerCase().includes(needle) ||
      command.group.toLowerCase().includes(needle),
  );
}

/** One entry per defined vocal, instrument, and song setting. Each can be injected many times. */
export function decorationCommands(pattern: Pattern): DecorationCommand[] {
  const commands: DecorationCommand[] = [];
  const vocals = pattern.slots.find((slot) => slot.id === 'vocals');
  for (const voice of vocals?.voices ?? []) {
    const tone = [voice.timbre, voice.range]
      .filter((part): part is string => Boolean(part?.trim()))
      .join(' ');
    commands.push({
      id: `singer:${voice.id}`,
      type: 'singer',
      ref: voice.id,
      label: voice.name.trim() || 'Singer',
      hint: vocals?.enabled ? tone || 'Vocal' : 'Vocals off',
      group: 'Vocals',
    });
  }
  for (const id of BAND_SLOT_IDS) {
    if (id === 'vocals') continue;
    const slot = pattern.slots.find((item) => item.id === id);
    if (!slot) continue;
    const style = stringKnob(slot);
    commands.push({
      id: `instrument:${id}`,
      type: 'instrument',
      ref: id,
      label: SLOT_LABEL[id],
      hint: slot.enabled ? style || 'Instrument' : 'Off',
      group: 'Instruments',
    });
  }
  commands.push(
    {
      id: 'pace:song',
      type: 'pace',
      ref: SONG_SOURCE,
      label: 'Pace',
      hint: `${pattern.song.bpm} · ${pattern.song.timeSignature}`,
      group: 'Song',
    },
    {
      id: 'key:song',
      type: 'key',
      ref: SONG_SOURCE,
      label: 'Key',
      hint: pattern.song.key || 'Key',
      group: 'Song',
    },
    {
      id: 'intensity:song',
      type: 'intensity',
      ref: SONG_SOURCE,
      label: 'Intensity',
      hint: `${energyToIntensity(pattern.song.energy)}/10`,
      group: 'Song',
    },
  );
  for (const effect of pattern.effects ?? []) {
    commands.push({
      id: `effect:${effect.id}`,
      type: 'effect',
      ref: effect.id,
      label: effect.name.trim() || 'Effect',
      hint: effectHint(effect.description),
      group: 'Effects',
    });
  }
  commands.push({
    id: NEW_EFFECT_COMMAND,
    type: 'effect',
    ref: '',
    label: 'New effect',
    hint: 'Register a sound, then drop it again',
    group: 'Effects',
  });
  return commands;
}

function effectHint(description: string): string {
  const text = description.replace(/\s+/g, ' ').trim();
  if (!text) return 'Drop this sound';
  return text.length > 42 ? `${text.slice(0, 42)}…` : text;
}

export function decorationFromCommand(command: DecorationCommand): LyricDecoration {
  switch (command.type) {
    case 'singer':
      return {
        type: 'singer',
        ref: command.ref,
        name: command.label,
        gender: '',
        range: '',
        timbre: '',
        delivery: '',
        language: '',
        notes: '',
        together: '',
      };
    case 'instrument':
      return { type: 'instrument', ref: command.ref, name: command.label, detail: '' };
    case 'pace':
      return { type: 'pace', ref: command.ref, bpm: '', meter: '', feel: '' };
    case 'key':
      return { type: 'key', ref: command.ref, value: '' };
    case 'intensity':
      return { type: 'intensity', ref: command.ref, value: '' };
    case 'effect':
      return { type: 'effect', ref: command.ref, name: command.label, description: '' };
  }
}

export function energyToIntensity(energy: number): string {
  const clamped = Math.min(100, Math.max(0, energy));
  return clampIntensityText(String(Math.round((clamped / 100) * 9) + 1));
}

export function intensityToEnergy(value: string): number {
  const n = Number(clampIntensityText(value));
  return Math.round(((n - 1) / 9) * 100);
}

export function slotLabel(id: string): string {
  if ((BAND_SLOT_IDS as readonly string[]).includes(id)) return SLOT_LABEL[id as BandSlotId];
  return id;
}

/** Fill a linked chip from the vocal, instrument, or song it points at. */
export function resolveDecoration(decoration: LyricDecoration, pattern: Pattern): LyricDecoration {
  if (!decoration.ref) return decoration;
  switch (decoration.type) {
    case 'singer': {
      const voice = findVoice(pattern, decoration.ref);
      if (!voice) return decoration;
      return {
        ...decoration,
        name: voice.name.trim() || decoration.name || 'Singer',
        gender: voice.gender || '',
        range: voice.range || '',
        timbre: voice.timbre || '',
        delivery: voice.delivery || '',
        language: pattern.song.language || decoration.language,
      };
    }
    case 'instrument': {
      if (!isInstrumentSlot(decoration.ref)) return decoration;
      const slot = findSlot(pattern, decoration.ref);
      if (!slot) return decoration;
      return { ...decoration, name: SLOT_LABEL[slot.id] };
    }
    case 'pace':
      if (decoration.ref !== SONG_SOURCE) return decoration;
      return {
        ...decoration,
        bpm: String(pattern.song.bpm || decoration.bpm),
        meter: pattern.song.timeSignature || decoration.meter,
      };
    case 'key':
      if (decoration.ref !== SONG_SOURCE) return decoration;
      return { ...decoration, value: pattern.song.key || decoration.value };
    case 'intensity':
      if (decoration.ref !== SONG_SOURCE) return decoration;
      return { ...decoration, value: energyToIntensity(pattern.song.energy) };
    case 'effect': {
      const effect = pattern.effects?.find((item) => item.id === decoration.ref);
      if (!effect) return decoration;
      return {
        ...decoration,
        name: effect.name.trim() || decoration.name || 'Effect',
        description: effect.description,
      };
    }
  }
}

export function sourceCaption(decoration: LyricDecoration): string {
  if (!decoration.ref) return '';
  switch (decoration.type) {
    case 'singer': {
      const name = decoration.name.trim() || 'This voice';
      return `${name} is defined on the Vocals tab. Editing it updates every ${name} chip.`;
    }
    case 'instrument': {
      const name = decoration.name.trim() || 'This instrument';
      return `${name} is defined on the ${name} tab. Editing it updates every ${name} chip. The line below is only this spot.`;
    }
    case 'pace':
      return 'Tempo and meter belong to the song. Every Pace chip uses them. Feel is only this spot.';
    case 'key':
      return 'The song key. Every Key chip shows it.';
    case 'intensity':
      return 'The song energy. Every Intensity chip shows it.';
    case 'effect': {
      const name = decoration.name.trim() || 'This effect';
      return `${name} is a registered effect. Editing it updates every ${name} chip.`;
    }
  }
}

function findVoice(pattern: Pattern, id: string): VocalVoice | undefined {
  return pattern.slots.find((slot) => slot.id === 'vocals')?.voices?.find((voice) => voice.id === id);
}

function findSlot(pattern: Pattern, id: string): BandSlot | undefined {
  return pattern.slots.find((slot) => slot.id === id);
}

function isInstrumentSlot(id: string): id is Exclude<BandSlotId, 'vocals'> {
  return id !== 'vocals' && (BAND_SLOT_IDS as readonly string[]).includes(id);
}

function stringKnob(slot: BandSlot): string {
  const text = Object.values(slot.knobs).find((value) => typeof value === 'string' && value.trim());
  return typeof text === 'string' ? text : '';
}

function instrumentProse(slot: BandSlot, detail: string): string {
  const label = SLOT_LABEL[slot.id];
  const traits = Object.entries(slot.knobs)
    .filter(([, value]) => typeof value === 'string' && value.trim())
    .map(([key, value]) => `${key} ${String(value).trim()}`);
  const notes = slot.notes.trim();
  const head = [label, ...traits, notes].filter(Boolean).join(', ');
  const local = detail.trim();
  if (!local) return `Instrument: ${head}.`;
  const sentence = `${local.charAt(0).toUpperCase()}${local.slice(1)}`;
  const period = /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
  return `Instrument: ${head}. ${period}`;
}

function leadVoice(pattern: Pattern): VocalVoice | undefined {
  return pattern.slots.find((slot) => slot.id === 'vocals')?.voices?.[0];
}

export function createDecoration(type: DecorationType, pattern: Pattern): LyricDecoration {
  const lead = leadVoice(pattern);
  switch (type) {
    case 'singer':
      return {
        type: 'singer',
        ref: lead?.id ?? '',
        name: lead?.name?.trim() || 'Lead',
        gender: lead?.gender || '',
        range: lead?.range || 'mid',
        timbre: lead?.timbre || '',
        delivery: lead?.delivery || 'melodic',
        language: pattern.song.language || 'English',
        notes: '',
        together: '',
      };
    case 'pace':
      return {
        type: 'pace',
        ref: SONG_SOURCE,
        bpm: String(pattern.song.bpm || 110),
        meter: pattern.song.timeSignature || '4/4',
        feel: '',
      };
    case 'instrument':
      return { type: 'instrument', ref: '', name: '', detail: '' };
    case 'key':
      return { type: 'key', ref: SONG_SOURCE, value: pattern.song.key || 'C major' };
    case 'intensity':
      return { type: 'intensity', ref: SONG_SOURCE, value: energyToIntensity(pattern.song.energy) };
    case 'effect':
      return { type: 'effect', ref: '', name: 'Effect', description: '' };
  }
}

/** Flat attrs for the TipTap atom. Unused fields stay empty. */
export function decorationToAttrs(decoration: LyricDecoration): Record<string, string> {
  const blank = {
    type: decoration.type,
    ref: '',
    name: '',
    gender: '',
    range: '',
    timbre: '',
    delivery: '',
    language: '',
    notes: '',
    together: '',
    bpm: '',
    meter: '',
    feel: '',
    detail: '',
    value: '',
    description: '',
  };
  return { ...blank, ...decoration, type: decoration.type };
}

/** TipTap document: one paragraph per lyric line, chips as inline atoms. */
export function lyricTextToDoc(text: string): JSONContent {
  const lines = text.split('\n');
  return {
    type: 'doc',
    content: (lines.length ? lines : ['']).map((line) => {
      const content = parseLyricLine(line).flatMap((segment): JSONContent[] => {
        if (segment.kind === 'text') {
          if (!segment.text) return [];
          return [{ type: 'text', text: segment.text }];
        }
        return [{ type: 'lyricDecoration', attrs: decorationToAttrs(segment.decoration) }];
      });
      return content.length ? { type: 'paragraph', content } : { type: 'paragraph' };
    }),
  };
}

export function docToLyricText(doc: JSONContent): string {
  return (doc.content ?? [])
    .map((block) =>
      (block.content ?? [])
        .map((node) => {
          if (node.type === 'text') return node.text ?? '';
          if (node.type === 'hardBreak') return '\n';
          if (node.type === 'lyricDecoration') {
            return decorationToToken(attrsToDecoration(node.attrs));
          }
          return '';
        })
        .join(''),
    )
    .join('\n');
}

export function attrsToDecoration(attrs: JSONContent['attrs']): LyricDecoration {
  const read = (key: string) => (attrs && typeof attrs[key] === 'string' ? attrs[key] : '');
  const type = read('type');
  const fields: Record<string, string> = {};
  for (const key of FIELD_ORDER[type as DecorationType] ?? []) {
    fields[key] = read(key);
  }
  return (
    decorationFromFields(type, fields) ?? {
      type: 'singer',
      ref: '',
      name: 'Singer',
      gender: '',
      range: '',
      timbre: '',
      delivery: '',
      language: '',
      notes: '',
      together: '',
    }
  );
}
