/** Stereo mastering rack for a single Lyria mix. Not stems. */

export type SpeakerMonitor = 'off' | 'mono' | 'small-speaker';

export interface GainModule {
  id: string;
  type: 'gain';
  enabled: boolean;
  gainDb: number;
}

export interface FilterModule {
  id: string;
  type: 'filter';
  enabled: boolean;
  mode: 'highpass' | 'lowpass' | 'bandpass' | 'notch';
  freq: number;
  q: number;
}

export interface EqBand {
  mode: 'lowshelf' | 'peaking' | 'highshelf';
  freq: number;
  gainDb: number;
  q: number;
}

export interface EqModule {
  id: string;
  type: 'eq';
  enabled: boolean;
  bands: EqBand[];
}

export interface SaturationModule {
  id: string;
  type: 'saturation';
  enabled: boolean;
  drive: number;
  mix: number;
}

export interface DelayModule {
  id: string;
  type: 'delay';
  enabled: boolean;
  timeMs: number;
  feedback: number;
  mix: number;
  pingPong: boolean;
}

export interface ReverbModule {
  id: string;
  type: 'reverb';
  enabled: boolean;
  decay: number;
  size: number;
  damp: number;
  preDelayMs: number;
  mix: number;
}

export interface WidthModule {
  id: string;
  type: 'width';
  enabled: boolean;
  /** 0 = mono, 1 = unchanged, 2 = extra wide. */
  width: number;
  /** Frequencies below this are summed to the center. 0 disables the crossover. */
  bassMonoHz: number;
}

export interface CompressorModule {
  id: string;
  type: 'compressor';
  enabled: boolean;
  thresholdDb: number;
  ratio: number;
  attack: number;
  release: number;
  makeupDb: number;
}

export interface LimiterModule {
  id: string;
  type: 'limiter';
  enabled: boolean;
  ceilingDb: number;
  release: number;
}

export type MasterModule =
  | GainModule
  | FilterModule
  | EqModule
  | SaturationModule
  | DelayModule
  | ReverbModule
  | WidthModule
  | CompressorModule
  | LimiterModule;

export type MasterModuleType = MasterModule['type'];

export interface MasterState {
  chain: MasterModule[];
  monitor: SpeakerMonitor;
  updatedAt: string;
  renderedAt?: string;
  renderedHash?: string;
}

export type MasterStatus = 'none' | 'clean' | 'stale' | 'unrendered';

export type MasterPresetId = 'flat' | 'speakers' | 'headphones' | 'warm';

export const MASTER_PRESETS: { id: MasterPresetId; label: string; detail: string }[] = [
  { id: 'flat', label: 'Flat', detail: 'Lyria mix, no processing' },
  { id: 'speakers', label: 'Speakers', detail: 'Narrower image, mono bass, presence' },
  { id: 'headphones', label: 'Headphones', detail: 'A little wider, with air' },
  { id: 'warm', label: 'Warm', detail: 'Low shelf and mild saturation' },
];

export const MASTER_MODULE_TYPES: { type: MasterModuleType; label: string }[] = [
  { type: 'gain', label: 'Gain' },
  { type: 'filter', label: 'Filter' },
  { type: 'eq', label: 'EQ' },
  { type: 'saturation', label: 'Saturation' },
  { type: 'delay', label: 'Delay' },
  { type: 'reverb', label: 'Reverb' },
  { type: 'width', label: 'Width' },
  { type: 'compressor', label: 'Compressor' },
  { type: 'limiter', label: 'Limiter' },
];

export const FILTER_MODE_OPTIONS: { label: string; value: FilterModule['mode'] }[] = [
  { label: 'High pass', value: 'highpass' },
  { label: 'Low pass', value: 'lowpass' },
  { label: 'Band pass', value: 'bandpass' },
  { label: 'Notch', value: 'notch' },
];

export const EQ_BAND_LABELS = ['Low', 'Low mid', 'Presence', 'Air'] as const;

const FILTER_MODES = new Set<FilterModule['mode']>(['highpass', 'lowpass', 'bandpass', 'notch']);

export function masterModuleLabel(type: MasterModuleType): string {
  return MASTER_MODULE_TYPES.find((item) => item.type === type)?.label ?? type;
}

export function emptyMaster(): MasterState {
  return { chain: [], monitor: 'off', updatedAt: new Date().toISOString() };
}

export function createModule(type: MasterModuleType): MasterModule {
  const mod = normalizeModule({ type, enabled: true, id: newId() }, true);
  if (!mod) throw new Error(`Unknown master module ${type}`);
  return mod;
}

export function createPresetChain(id: MasterPresetId): MasterModule[] {
  switch (id) {
    case 'flat':
      return [];
    case 'speakers':
      return [
        patched('filter', { mode: 'highpass', freq: 30, q: 0.7 }),
        patched('width', { width: 0.7, bassMonoHz: 120 }),
        patched('eq', {
          bands: [
            { mode: 'lowshelf', freq: 120, gainDb: 0, q: 0.7 },
            { mode: 'peaking', freq: 800, gainDb: -1.5, q: 1 },
            { mode: 'peaking', freq: 3200, gainDb: 2, q: 1 },
            { mode: 'highshelf', freq: 10000, gainDb: -1, q: 0.7 },
          ],
        }),
        patched('compressor', {
          thresholdDb: -18,
          ratio: 2.5,
          attack: 0.02,
          release: 0.2,
          makeupDb: 2,
        }),
        patched('limiter', { ceilingDb: -1, release: 0.05 }),
      ];
    case 'headphones':
      return [
        patched('width', { width: 1.15, bassMonoHz: 0 }),
        patched('eq', {
          bands: [
            { mode: 'lowshelf', freq: 80, gainDb: 1, q: 0.7 },
            { mode: 'peaking', freq: 250, gainDb: 0, q: 1 },
            { mode: 'peaking', freq: 3000, gainDb: 0.5, q: 1 },
            { mode: 'highshelf', freq: 10000, gainDb: 1.5, q: 0.7 },
          ],
        }),
      ];
    case 'warm':
      return [
        patched('eq', {
          bands: [
            { mode: 'lowshelf', freq: 150, gainDb: 2.5, q: 0.7 },
            { mode: 'peaking', freq: 400, gainDb: 0.5, q: 1 },
            { mode: 'peaking', freq: 3000, gainDb: 0, q: 1 },
            { mode: 'highshelf', freq: 8000, gainDb: -1.5, q: 0.7 },
          ],
        }),
        patched('saturation', { drive: 0.28, mix: 0.4 }),
      ];
    default:
      return [];
  }
}

/** Stable hash of the audible chain. Monitor is excluded. */
export function hashChain(chain: MasterModule[]): string {
  const json = JSON.stringify(normalizeChain(chain, false));
  return `${fnv(json, 0x811c9dc5).toString(16).padStart(8, '0')}${fnv(json, 0x811c9dc5 ^ 0x9e3779b9)
    .toString(16)
    .padStart(8, '0')}`;
}

export function normalizeChain(chain: unknown, mintIds = false): MasterModule[] {
  if (!Array.isArray(chain)) return [];
  const out: MasterModule[] = [];
  for (const item of chain) {
    const mod = normalizeModule(item, mintIds);
    if (mod) out.push(mod);
  }
  return out;
}

export function normalizeMaster(raw: unknown): MasterState | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Partial<MasterState>;
  const chain = normalizeChain(src.chain, true);
  const monitor: SpeakerMonitor =
    src.monitor === 'mono' || src.monitor === 'small-speaker' ? src.monitor : 'off';
  const updatedAt =
    typeof src.updatedAt === 'string' && src.updatedAt ? src.updatedAt : new Date().toISOString();
  const state: MasterState = { chain, monitor, updatedAt };
  if (typeof src.renderedAt === 'string' && src.renderedAt) state.renderedAt = src.renderedAt;
  if (typeof src.renderedHash === 'string' && src.renderedHash)
    state.renderedHash = src.renderedHash;
  if (!state.chain.length && state.monitor === 'off' && !state.renderedHash && !state.renderedAt) {
    return null;
  }
  return state;
}

export function masterStatus(master: MasterState | null | undefined): MasterStatus {
  const state = normalizeMaster(master);
  if (!state || !state.chain.some((mod) => mod.enabled)) return 'none';
  if (!state.renderedHash) return 'unrendered';
  if (state.renderedHash !== hashChain(state.chain)) return 'stale';
  return 'clean';
}

export function masterExportHint(status: MasterStatus): string {
  switch (status) {
    case 'clean':
      return 'Album and video export use the mastered MP3.';
    case 'stale':
      return 'Master rack changed since the last render. Album and video export will use the Lyria mix until you render.';
    case 'unrendered':
      return 'Master rack is not rendered. Album and video export will use the Lyria mix.';
    default:
      return '';
  }
}

export function normalizeModule(raw: unknown, mintIds = false): MasterModule | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Partial<MasterModule> & { bands?: unknown };
  if (typeof src.type !== 'string') return null;
  const id = typeof src.id === 'string' && src.id.trim() ? src.id.trim() : mintIds ? newId() : '';
  const enabled = src.enabled !== false;
  switch (src.type) {
    case 'gain':
      return {
        id,
        type: 'gain',
        enabled,
        gainDb: roundStep(clamp(num(src.gainDb, 0), -24, 24), 0.1),
      };
    case 'filter':
      return {
        id,
        type: 'filter',
        enabled,
        mode: FILTER_MODES.has(src.mode as FilterModule['mode'])
          ? (src.mode as FilterModule['mode'])
          : 'highpass',
        freq: roundStep(clamp(num(src.freq, 80), 20, 20000), 1),
        q: roundStep(clamp(num(src.q, 0.7), 0.1, 18), 0.1),
      };
    case 'eq':
      return { id, type: 'eq', enabled, bands: normalizeBands(src.bands) };
    case 'saturation':
      return {
        id,
        type: 'saturation',
        enabled,
        drive: roundStep(clamp(num(src.drive, 0.3), 0, 1), 0.01),
        mix: roundStep(clamp(num(src.mix, 0.4), 0, 1), 0.01),
      };
    case 'delay':
      return {
        id,
        type: 'delay',
        enabled,
        timeMs: roundStep(clamp(num(src.timeMs, 320), 1, 2000), 1),
        feedback: roundStep(clamp(num(src.feedback, 0.35), 0, 0.9), 0.01),
        mix: roundStep(clamp(num(src.mix, 0.25), 0, 1), 0.01),
        pingPong: Boolean(src.pingPong),
      };
    case 'reverb':
      return {
        id,
        type: 'reverb',
        enabled,
        decay: roundStep(clamp(num(src.decay, 1.8), 0.2, 8), 0.1),
        size: roundStep(clamp(num(src.size, 0.6), 0, 1), 0.01),
        damp: roundStep(clamp(num(src.damp, 0.4), 0, 1), 0.01),
        preDelayMs: roundStep(clamp(num(src.preDelayMs, 20), 0, 200), 1),
        mix: roundStep(clamp(num(src.mix, 0.2), 0, 1), 0.01),
      };
    case 'width':
      return {
        id,
        type: 'width',
        enabled,
        width: roundStep(clamp(num(src.width, 1), 0, 2), 0.01),
        bassMonoHz: roundStep(clamp(num(src.bassMonoHz, 0), 0, 400), 1),
      };
    case 'compressor':
      return {
        id,
        type: 'compressor',
        enabled,
        thresholdDb: roundStep(clamp(num(src.thresholdDb, -18), -60, 0), 0.1),
        ratio: roundStep(clamp(num(src.ratio, 3), 1, 20), 0.1),
        attack: roundStep(clamp(num(src.attack, 0.01), 0.001, 0.5), 0.001),
        release: roundStep(clamp(num(src.release, 0.2), 0.01, 1), 0.01),
        makeupDb: roundStep(clamp(num(src.makeupDb, 0), 0, 24), 0.1),
      };
    case 'limiter':
      return {
        id,
        type: 'limiter',
        enabled,
        ceilingDb: roundStep(clamp(num(src.ceilingDb, -1), -12, -0.1), 0.1),
        release: roundStep(clamp(num(src.release, 0.05), 0.01, 0.5), 0.01),
      };
    default:
      return null;
  }
}

const EQ_MODES = ['lowshelf', 'peaking', 'peaking', 'highshelf'] as const;
const EQ_DEFAULTS = [
  { freq: 120, gainDb: 0, q: 0.7 },
  { freq: 400, gainDb: 0, q: 1 },
  { freq: 3000, gainDb: 0, q: 1 },
  { freq: 10000, gainDb: 0, q: 0.7 },
];

function normalizeBands(raw: unknown): EqBand[] {
  const input = Array.isArray(raw) ? raw : [];
  return EQ_MODES.map((mode, index) => {
    const src = (input[index] ?? {}) as Partial<EqBand>;
    const fallback = EQ_DEFAULTS[index]!;
    return {
      mode,
      freq: roundStep(clamp(num(src.freq, fallback.freq), 20, 20000), 1),
      gainDb: roundStep(clamp(num(src.gainDb, fallback.gainDb), -18, 18), 0.1),
      q: roundStep(clamp(num(src.q, fallback.q), 0.1, 18), 0.1),
    };
  });
}

function patched(type: MasterModuleType, patch: Record<string, unknown>): MasterModule {
  const mod = normalizeModule({ ...patch, type, enabled: true, id: newId() }, true);
  if (!mod) throw new Error(`Unknown master module ${type}`);
  return mod;
}

function newId(): string {
  return crypto.randomUUID();
}

function num(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundStep(value: number, step: number): number {
  const rounded = Math.round(value / step) * step;
  const text = step.toString();
  const dot = text.indexOf('.');
  const digits = dot < 0 ? 0 : text.length - dot - 1;
  const next = Number(rounded.toFixed(digits));
  return Object.is(next, -0) ? 0 : next;
}

function fnv(text: string, seed: number): number {
  let hash = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
