import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  emptyFieldHistory,
  normalizeFieldHistory,
  type SongFieldHistory,
} from '../../src/models/fieldHistory';

function historyDir(): string {
  const dir = path.join(app.getPath('userData'), 'field-history');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function safeSongId(id: string): string {
  if (!/^[\w-]{1,128}$/.test(id)) throw new Error('Invalid song id');
  return id;
}

function historyFile(songId: string): string {
  return path.join(historyDir(), `${safeSongId(songId)}.json`);
}

export function loadFieldHistory(songId: string): SongFieldHistory {
  const id = safeSongId(songId);
  const file = historyFile(id);
  if (!fs.existsSync(file)) return emptyFieldHistory(id);
  try {
    return normalizeFieldHistory(JSON.parse(fs.readFileSync(file, 'utf8')), id);
  } catch {
    return emptyFieldHistory(id);
  }
}

export function saveFieldHistory(raw: unknown): SongFieldHistory {
  const songId =
    raw && typeof raw === 'object' && typeof (raw as { songId?: unknown }).songId === 'string'
      ? (raw as { songId: string }).songId
      : '';
  const history = normalizeFieldHistory(raw, safeSongId(songId));
  fs.writeFileSync(historyFile(history.songId), JSON.stringify(history, null, 2), 'utf8');
  return history;
}

export function deleteFieldHistory(songId: string): void {
  const file = historyFile(songId);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

export function copyFieldHistory(fromId: string, toId: string): SongFieldHistory {
  const history = loadFieldHistory(fromId);
  history.songId = safeSongId(toId);
  return saveFieldHistory(history);
}
