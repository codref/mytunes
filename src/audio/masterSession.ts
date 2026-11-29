import { ref, shallowRef } from 'vue';
import type { MasterModule, SpeakerMonitor } from '@/models/masterRack';

/** A/B against the dry Lyria mix. Session only — not written into the render. */
export const masterBypass = ref(false);

/** Output RMS 0–1 while the live rack is running. */
export const masterLevel = ref(0);

/**
 * Chain the player should audition right now.
 * Updated on each knob move without rewriting the generation list.
 */
export const masterPreview = shallowRef<{
  id: string;
  chain: MasterModule[];
  monitor: SpeakerMonitor;
} | null>(null);

/** While set, the bottom player wraps playback inside this window. */
export const previewLoop = ref<{ start: number; end: number } | null>(null);

export const previewClock = ref({ current: 0, duration: 0, playing: false });

export interface PreviewTransport {
  play: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
}

export const previewTransport = shallowRef<PreviewTransport | null>(null);

/** Starts the player AudioContext inside a click or drag, before a knob is applied. */
export const primeMasterAudio = shallowRef<(() => void) | null>(null);

export const PREVIEW_PHRASE_SECONDS = 12;
