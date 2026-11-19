import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  emptyVersionLayout,
  normalizeVersionLayout,
  type SongVersionLayout,
} from '../../src/models/versionLayout';

function layoutDir(): string {
  const dir = path.join(app.getPath('userData'), 'version-layout');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function safeSongId(id: string): string {
  if (!/^[\w-]{1,128}$/.test(id)) throw new Error('Invalid song id');
  return id;
}

function layoutFile(songId: string): string {
  return path.join(layoutDir(), `${safeSongId(songId)}.json`);
}

export function loadVersionLayout(songId: string): SongVersionLayout {
  const id = safeSongId(songId);
  const file = layoutFile(id);
  if (!fs.existsSync(file)) return emptyVersionLayout(id);
  try {
    return normalizeVersionLayout(JSON.parse(fs.readFileSync(file, 'utf8')), id);
  } catch {
    return emptyVersionLayout(id);
  }
}

export function saveVersionLayout(raw: unknown): SongVersionLayout {
  const songId =
    raw && typeof raw === 'object' && typeof (raw as { songId?: unknown }).songId === 'string'
      ? (raw as { songId: string }).songId
      : '';
  const layout = normalizeVersionLayout(raw, safeSongId(songId));
  fs.writeFileSync(layoutFile(layout.songId), JSON.stringify(layout, null, 2), 'utf8');
  return layout;
}

export function deleteVersionLayout(songId: string): void {
  const file = layoutFile(songId);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

export function copyVersionLayout(fromId: string, toId: string): SongVersionLayout {
  const layout = loadVersionLayout(fromId);
  layout.songId = safeSongId(toId);
  return saveVersionLayout(layout);
}
