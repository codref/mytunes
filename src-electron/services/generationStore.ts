import fs from 'node:fs';
import path from 'node:path';
import { app, protocol } from 'electron';
import type { CaptionCue } from '../../src/models/captionCues';
import type { GenerationRecord } from '../../src/models/generation';
import { hashChain, normalizeMaster, type MasterState } from '../../src/models/masterRack';
import {
  createDefaultPattern,
  normalizePattern,
  type LyriaMode,
  type Pattern,
} from '../../src/models/pattern';
import { createSong, type Song } from '../../src/models/song';
import {
  attachCoverUrl,
  copyCover,
  getAlbumCoverPath,
  getAlbumImagePath,
  getCoverPath,
} from './coverStore';
import { saveSong } from './songStore';

const SCHEMA = 'mytunes';

export function generationsDir(): string {
  const dir = path.join(app.getPath('userData'), 'generations');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function indexPath(): string {
  return path.join(generationsDir(), 'index.json');
}

export function loadGenerations(filter?: { songId?: string }): GenerationRecord[] {
  const file = indexPath();
  let list: GenerationRecord[] = [];
  if (fs.existsSync(file)) {
    try {
      list = JSON.parse(fs.readFileSync(file, 'utf8')) as GenerationRecord[];
    } catch {
      list = [];
    }
  }
  if (filter?.songId) {
    list = list.filter(
      (g) => g.songId === filter.songId || (!g.songId && g.patternId === filter.songId),
    );
  }
  return list.map(normalizeGeneration);
}

function normalizeGeneration(g: GenerationRecord): GenerationRecord {
  if (!g.audioFileUrl) {
    g.audioFileUrl = `${SCHEMA}://generation/${g.id}`;
  }
  if (g.master) {
    const master = normalizeMaster(g.master);
    if (master) g.master = master;
    else delete g.master;
  }
  return g;
}

export type GenerationPatch = Partial<
  Pick<
    GenerationRecord,
    | 'lyricsText'
    | 'arrangementNotes'
    | 'userNotes'
    | 'lyricsMatchScore'
    | 'lyricsMismatch'
    | 'frozen'
    | 'frozenAt'
  >
> & { master?: MasterState | null };

export function masterAudioPath(id: string): string {
  return path.join(generationsDir(), `${id}.master.mp3`);
}

function removeMasterFile(id: string): void {
  const file = masterAudioPath(id);
  if (fs.existsSync(file)) fs.rmSync(file);
}

/** Master MP3 only when the file matches the saved chain. */
export function getFreshMasterAudioPath(id: string): string | null {
  const rec = findGenerationById(id);
  if (!rec?.master?.renderedHash) return null;
  if (rec.master.renderedHash !== hashChain(rec.master.chain)) return null;
  const file = masterAudioPath(id);
  return fs.existsSync(file) ? file : null;
}

/** Fresh master when one exists, otherwise the Lyria take. */
export function getDeliveryAudioPath(id: string): string | null {
  return getFreshMasterAudioPath(id) ?? getGenerationAudioPath(id);
}

function saveIndex(records: GenerationRecord[]): void {
  fs.writeFileSync(indexPath(), JSON.stringify(records, null, 2), 'utf8');
}

export function findGenerationByHash(
  promptHash: string,
  mode: LyriaMode,
  songId?: string,
): GenerationRecord | undefined {
  return loadGenerations(songId ? { songId } : undefined).find(
    (g) => g.promptHash === promptHash && g.mode === mode,
  );
}

export function findGenerationById(id: string): GenerationRecord | undefined {
  return loadGenerations().find((g) => g.id === id);
}

export function patchGeneration(id: string, patch: GenerationPatch): GenerationRecord | null {
  const list = loadGenerations();
  const idx = list.findIndex((g) => g.id === id);
  if (idx < 0) return null;
  const { master, ...rest } = patch;
  const next: GenerationRecord = { ...list[idx]!, ...rest };
  if ('master' in patch) applyMasterField(next, master ?? null);
  list[idx] = next;
  saveIndex(list);
  return normalizeGeneration(next);
}

function applyMasterField(record: GenerationRecord, master: MasterState | null): void {
  if (!master) {
    removeMasterFile(record.id);
    delete record.master;
    return;
  }
  const normalized = normalizeMaster(master);
  if (!normalized || (normalized.chain.length === 0 && normalized.monitor === 'off')) {
    removeMasterFile(record.id);
    delete record.master;
    return;
  }
  if (normalized.chain.length === 0) {
    removeMasterFile(record.id);
    delete normalized.renderedAt;
    delete normalized.renderedHash;
  }
  record.master = normalized;
}

/** Mark a take as frozen (album-ready) or clear the freeze flag. */
export function setGenerationFrozen(id: string, frozen: boolean): GenerationRecord {
  const existing = findGenerationById(id);
  if (!existing) throw new Error('Generation not found');
  const patch: Partial<GenerationRecord> = {};
  if (frozen) {
    patch.frozen = true;
    patch.frozenAt = new Date().toISOString();
  } else {
    // Explicit clear — patch merge would keep stale frozenAt if we only omit keys.
    const list = loadGenerations();
    const idx = list.findIndex((g) => g.id === id);
    if (idx < 0) throw new Error('Generation not found');
    const next = { ...list[idx]! };
    delete next.frozen;
    delete next.frozenAt;
    list[idx] = next;
    saveIndex(list);
    return normalizeGeneration(next);
  }
  const updated = patchGeneration(id, patch);
  if (!updated) throw new Error('Generation not found');
  return normalizeGeneration(updated);
}

export function saveGeneration(input: {
  songId: string;
  pattern: Pattern;
  mode: LyriaMode;
  model: string;
  costUsd: number;
  promptHash: string;
  compiledPrompt: string;
  lyricsText?: string;
  arrangementNotes?: string;
  captionCues?: CaptionCue[];
  lyricsMatchScore?: number;
  lyricsMismatch?: boolean;
  audioBase64: string;
}): GenerationRecord {
  const id = crypto.randomUUID();
  const audioPath = path.join(generationsDir(), `${id}.mp3`);
  fs.writeFileSync(audioPath, Buffer.from(input.audioBase64, 'base64'));

  const record: GenerationRecord = {
    id,
    createdAt: new Date().toISOString(),
    songId: input.songId,
    patternId: input.pattern.id,
    patternName: input.pattern.name,
    mode: input.mode,
    model: input.model,
    costUsd: input.costUsd,
    promptHash: input.promptHash,
    compiledPrompt: input.compiledPrompt,
    patternSnapshot: structuredClone(input.pattern),
    audioPath,
    audioFileUrl: `${SCHEMA}://generation/${id}`,
  };
  if (input.lyricsText) {
    record.lyricsText = input.lyricsText;
  }
  if (input.arrangementNotes) {
    record.arrangementNotes = input.arrangementNotes;
  }
  if (input.captionCues?.length) {
    record.captionCues = input.captionCues;
  }
  if (input.lyricsMatchScore != null) {
    record.lyricsMatchScore = input.lyricsMatchScore;
  }
  if (input.lyricsMismatch != null) {
    record.lyricsMismatch = input.lyricsMismatch;
  }

  const list = loadGenerations();
  list.unshift(record);
  saveIndex(list.slice(0, 200));
  return record;
}

export function getGenerationAudioPath(id: string): string | null {
  const rec = findGenerationById(id);
  if (!rec) return null;
  return fs.existsSync(rec.audioPath) ? rec.audioPath : null;
}

function patternFromSourceGeneration(source: GenerationRecord, name: string): Pattern {
  if (source.patternSnapshot) {
    const pattern = normalizePattern(JSON.parse(JSON.stringify(source.patternSnapshot)) as Pattern);
    pattern.id = crypto.randomUUID();
    pattern.name = name;
    return pattern;
  }
  const partial: Parameters<typeof createDefaultPattern>[0] = {
    id: crypto.randomUUID(),
    name,
    lyriaMode: source.mode,
    compiledPrompt: source.compiledPrompt,
  };
  if (source.lyricsText?.trim()) {
    partial.lyrics = { text: source.lyricsText, source: 'generated' };
  }
  return createDefaultPattern(partial);
}

/** Fork a take into a new song thread with knobs/lyrics + copied audio. */
export function cloneGenerationToSong(
  sourceGenerationId: string,
  name: string,
): { song: Song; generation: GenerationRecord } {
  const source = findGenerationById(sourceGenerationId);
  if (!source) {
    throw new Error('Generation not found');
  }
  const srcAudio = getGenerationAudioPath(source.id);
  if (!srcAudio) {
    throw new Error('Audio file missing for this version');
  }

  const songName = name.trim() || `${source.patternName} (fork)`;
  const pattern = patternFromSourceGeneration(source, songName);
  const newGenId = crypto.randomUUID();
  const audioPath = path.join(generationsDir(), `${newGenId}.mp3`);
  fs.copyFileSync(srcAudio, audioPath);

  const generation: GenerationRecord = {
    id: newGenId,
    createdAt: new Date().toISOString(),
    songId: pattern.id,
    patternId: pattern.id,
    patternName: pattern.name,
    mode: source.mode,
    model: source.model,
    costUsd: source.costUsd,
    promptHash: source.promptHash,
    compiledPrompt: source.compiledPrompt,
    patternSnapshot: structuredClone(pattern),
    audioPath,
    audioFileUrl: `${SCHEMA}://generation/${newGenId}`,
  };
  if (source.lyricsText) generation.lyricsText = source.lyricsText;
  if (source.arrangementNotes) generation.arrangementNotes = source.arrangementNotes;
  if (source.captionCues?.length) generation.captionCues = source.captionCues;
  if (source.lyricsMatchScore != null) generation.lyricsMatchScore = source.lyricsMatchScore;
  if (source.lyricsMismatch != null) generation.lyricsMismatch = source.lyricsMismatch;
  if (source.master) {
    const master = normalizeMaster(JSON.parse(JSON.stringify(source.master)) as MasterState);
    if (master) {
      const srcMaster = masterAudioPath(source.id);
      if (fs.existsSync(srcMaster)) {
        fs.copyFileSync(srcMaster, masterAudioPath(newGenId));
        generation.master = master;
      } else {
        delete master.renderedAt;
        delete master.renderedHash;
        if (master.chain.length || master.monitor !== 'off') generation.master = master;
      }
    }
  }

  const song = createSong(pattern, {
    id: pattern.id,
    name: pattern.name,
    activeGenerationId: generation.id,
  });
  const savedSong = saveSong(song);
  if (source.songId) {
    copyCover(source.songId, savedSong.id);
  }

  const list = loadGenerations();
  list.unshift(generation);
  saveIndex(list.slice(0, 200));

  return { song: attachCoverUrl(savedSong), generation: normalizeGeneration(generation) };
}

export function registerAudioProtocol(): void {
  if (protocol.isProtocolRegistered(SCHEMA)) return;
  protocol.registerFileProtocol(SCHEMA, (request, callback) => {
    try {
      const url = new URL(request.url);
      const id = url.pathname.replace(/^\//, '');
      const kind = (url.hostname || '').toLowerCase();
      let filePath: string | null = null;
      if (kind === 'cover') {
        const cover = getCoverPath(id);
        filePath = fs.existsSync(cover) ? cover : null;
      } else if (kind === 'album-cover') {
        const cover = getAlbumCoverPath(id);
        filePath = fs.existsSync(cover) ? cover : null;
      } else if (kind === 'master') {
        const master = masterAudioPath(id);
        filePath = fs.existsSync(master) ? master : null;
      } else if (kind === 'album-image') {
        // pathname: /{albumId}/{imageId}
        const parts = id.split('/').filter(Boolean);
        const albumId = parts[0] ?? '';
        const imageId = parts[1] ?? '';
        const image = albumId && imageId ? getAlbumImagePath(albumId, imageId) : '';
        filePath = image && fs.existsSync(image) ? image : null;
      } else {
        // generation (default) — pathname is the generation id
        filePath = getGenerationAudioPath(id);
      }
      if (!filePath) {
        callback({ error: -6 });
        return;
      }
      callback({
        path: filePath,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Expose-Headers': 'Accept-Ranges, Content-Length, Content-Range',
        },
      });
    } catch {
      callback({ error: -2 });
    }
  });
}

/** @deprecated Prefer songStore — kept for migration helpers / old IPC. */
function patternsDir(): string {
  const dir = path.join(app.getPath('userData'), 'patterns');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function listPatterns(): Pattern[] {
  const dir = patternsDir();
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  const patterns: Pattern[] = [];
  for (const file of files) {
    try {
      patterns.push(
        normalizePattern(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Pattern),
      );
    } catch {
      /* skip */
    }
  }
  return patterns.sort((a, b) => a.name.localeCompare(b.name));
}

export function savePattern(pattern: Pattern): Pattern {
  normalizePattern(pattern);
  const file = path.join(patternsDir(), `${pattern.id}.json`);
  fs.writeFileSync(file, JSON.stringify(pattern, null, 2), 'utf8');
  return pattern;
}

export function deletePattern(id: string): void {
  const file = path.join(patternsDir(), `${id}.json`);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

export function loadPattern(id: string): Pattern | null {
  const file = path.join(patternsDir(), `${id}.json`);
  if (!fs.existsSync(file)) return null;
  return normalizePattern(JSON.parse(fs.readFileSync(file, 'utf8')) as Pattern);
}
