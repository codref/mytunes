import type { CaptionCue } from './captionCues';
import type { MasterState } from './masterRack';
import type { LyriaMode, Pattern } from './pattern';

export interface GenerationRecord {
  id: string;
  createdAt: string;
  /** Owning song project (preferred). */
  songId?: string;
  patternId: string;
  patternName: string;
  mode: LyriaMode;
  model: string;
  costUsd: number;
  promptHash: string;
  compiledPrompt: string;
  /** Full Pattern clone at generate time — used to restore knobs/lyrics/mode. */
  patternSnapshot?: Pattern;
  /** Sung lyrics extracted from Lyria's return (arrangement prose stripped). */
  lyricsText?: string;
  /** Production / segment commentary Lyria appended after the lyric captions. */
  arrangementNotes?: string;
  /** Timed lyric cues from Lyria (for SRT export). */
  captionCues?: CaptionCue[];
  /** User annotation for this take (what worked, what to keep). */
  userNotes?: string;
  /** When true, this take is a released freeze candidate (album track). */
  frozen?: boolean;
  /** ISO timestamp set when frozen; cleared on unfreeze. */
  frozenAt?: string;
  /** How closely Lyria's returned transcript matches the user lyric sheet (0–1). */
  lyricsMatchScore?: number;
  /** True when user supplied lyrics and overlap is suspiciously low. */
  lyricsMismatch?: boolean;
  audioPath: string;
  audioFileUrl?: string;
  /** Stereo master rack for this take. The Lyria MP3 stays the dry source. */
  master?: MasterState;
}

/** Best-effort Pattern restore when an old generation has no snapshot. */
export function patternFromGeneration(g: GenerationRecord): Pattern | null {
  if (!g.patternSnapshot) return null;
  // Generations live in a Pinia ref — nested snapshots are Vue proxies.
  // structuredClone() throws DataCloneError on proxies; JSON round-trip is safe.
  return JSON.parse(JSON.stringify(g.patternSnapshot)) as Pattern;
}
