import { buildRackGraph } from '@/audio/buildRackGraph';
import type { MasterModule } from '@/models/masterRack';

/** Decode the Lyria MP3, run the rack with no speaker-check, and return 16-bit stereo WAV. */
export async function renderMasterWav(
  audioUrl: string,
  chain: MasterModule[],
): Promise<Uint8Array> {
  const decodeCtx = new AudioContext();
  try {
    const response = await fetch(audioUrl);
    if (!response.ok) throw new Error('Could not read the take audio');
    const encoded = await response.arrayBuffer();
    const decoded = await decodeCtx.decodeAudioData(encoded.slice(0));
    if (!decoded.length || !decoded.sampleRate) throw new Error('Take audio is empty');

    const tail = Math.ceil(renderTailSeconds(chain) * decoded.sampleRate);
    const offline = new OfflineAudioContext(2, decoded.length + tail, decoded.sampleRate);
    const source = offline.createBufferSource();
    source.buffer = stereoBuffer(offline, decoded);
    const graph = buildRackGraph(offline, chain, { includeMonitor: 'off' });
    source.connect(graph.input);
    graph.output.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    graph.dispose();
    return audioBufferToWav(rendered);
  } finally {
    await decodeCtx.close();
  }
}

function renderTailSeconds(chain: MasterModule[]): number {
  let tail = 0;
  for (const mod of chain) {
    if (!mod.enabled) continue;
    if (mod.type === 'reverb') {
      tail = Math.max(tail, mod.preDelayMs / 1000 + Math.min(6, mod.decay * (0.35 + mod.size)));
    }
    if (mod.type === 'delay') {
      tail = Math.max(tail, (mod.timeMs / 1000) * 6);
    }
  }
  return Math.min(8, tail);
}

function stereoBuffer(ctx: BaseAudioContext, buffer: AudioBuffer): AudioBuffer {
  if (buffer.numberOfChannels >= 2) return buffer;
  const stereo = ctx.createBuffer(2, buffer.length, buffer.sampleRate);
  const mono = buffer.getChannelData(0);
  stereo.copyToChannel(mono, 0);
  stereo.copyToChannel(mono, 1);
  return stereo;
}

export function audioBufferToWav(buffer: AudioBuffer): Uint8Array {
  const frames = buffer.length;
  const sampleRate = buffer.sampleRate;
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const dataSize = frames * 4;
  const out = new Uint8Array(44 + dataSize);
  const view = new DataView(out.buffer);
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    view.setInt16(offset, floatTo16(left[i] ?? 0), true);
    offset += 2;
    view.setInt16(offset, floatTo16(right[i] ?? 0), true);
    offset += 2;
  }
  return out;
}

function floatTo16(sample: number): number {
  const clamped = Math.max(-1, Math.min(1, sample));
  return clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
}

function writeString(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}
