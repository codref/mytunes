import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { GenerationRecord } from '../../src/models/generation';
import { hashChain, normalizeMaster } from '../../src/models/masterRack';
import {
  findGenerationById,
  generationsDir,
  masterAudioPath,
  patchGeneration,
} from './generationStore';
import { resolveFfmpegPath } from './videoExport';

const MAX_WAV_BYTES = 200 * 1024 * 1024;

/**
 * Encode a renderer-produced WAV into generations/{id}.master.mp3 and stamp the chain hash.
 * The Lyria MP3 is left untouched. A failed encode does not replace a previous master.
 */
export async function renderGenerationMaster(
  id: string,
  wav: Buffer,
  chainHash: string,
): Promise<GenerationRecord> {
  const existing = findGenerationById(id);
  if (!existing) throw new Error('Generation not found');
  const master = normalizeMaster(existing.master);
  if (!master || !master.chain.some((mod) => mod.enabled)) {
    throw new Error('Add an active module before rendering');
  }
  if (hashChain(master.chain) !== chainHash) {
    throw new Error('The rack changed before render finished. Render again.');
  }
  if (wav.length < 44 || wav.length > MAX_WAV_BYTES) {
    throw new Error('Unexpected master audio size');
  }
  if (wav.toString('ascii', 0, 4) !== 'RIFF') {
    throw new Error('Master audio is not a WAV');
  }

  const dir = generationsDir();
  const wavPath = path.join(dir, `${id}.render.wav`);
  const tmpMp3 = path.join(dir, `${id}.master.tmp.mp3`);
  const mp3Path = masterAudioPath(id);
  fs.writeFileSync(wavPath, wav);
  try {
    const ffmpegBin = resolveFfmpegPath();
    await runFfmpeg(ffmpegBin, [
      '-y',
      '-i',
      wavPath,
      '-vn',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '320k',
      tmpMp3,
    ]);
    if (!fs.existsSync(tmpMp3)) throw new Error('Master encode failed');
    fs.renameSync(tmpMp3, mp3Path);
  } finally {
    fs.rmSync(wavPath, { force: true });
    if (fs.existsSync(tmpMp3)) fs.rmSync(tmpMp3, { force: true });
  }

  const updated = patchGeneration(id, {
    master: {
      ...master,
      renderedAt: new Date().toISOString(),
      renderedHash: chainHash,
    },
  });
  if (!updated) throw new Error('Generation not found');
  return updated;
}

export function wavBuffer(raw: unknown): Buffer {
  if (Buffer.isBuffer(raw)) return raw;
  if (raw instanceof Uint8Array) return Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
  if (raw instanceof ArrayBuffer) return Buffer.from(raw);
  throw new Error('Expected WAV bytes');
}

function runFfmpeg(ffmpegBin: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegBin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      err += chunk.toString('utf8');
    });
    child.on('error', (error) => {
      reject(new Error(`Failed to start ffmpeg: ${error.message}`));
    });
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      const tail = err.trim().split('\n').slice(-8).join('\n');
      reject(new Error(`ffmpeg exited with code ${code}${tail ? `: ${tail}` : ''}`));
    });
  });
}
