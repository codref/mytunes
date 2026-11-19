import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  createAlbum,
  normalizeAlbum,
  type Album,
  type AlbumImage,
} from '../../src/models/album';
import type { GenerationRecord } from '../../src/models/generation';
import {
  albumImageExists,
  albumImageFileUrl,
  attachAlbumCoverUrl,
  deleteAlbumCover,
  deleteAlbumImage,
  deleteAlbumImagesFolder,
  stripAlbumCoverUrlForPersist,
  writeAlbumImageJpeg,
} from './coverStore';

function albumsDir(): string {
  const dir = path.join(app.getPath('userData'), 'albums');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function albumFile(id: string): string {
  return path.join(albumsDir(), `${id}.json`);
}

function generationsIndexPath(): string {
  return path.join(app.getPath('userData'), 'generations', 'index.json');
}

function readGenerationIndex(): GenerationRecord[] {
  const file = generationsIndexPath();
  if (!fs.existsSync(file)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(raw) ? (raw as GenerationRecord[]) : [];
  } catch {
    return [];
  }
}

function generationExists(generationId: string): boolean {
  if (!generationId) return false;
  return readGenerationIndex().some((g) => g.id === generationId);
}

function pruneMissingTracks(album: Album): Album {
  const trackIds = album.trackIds.filter((id) => generationExists(id));
  if (trackIds.length === album.trackIds.length) return album;
  return { ...album, trackIds };
}

function attachAlbumImageUrls(album: Album): Album {
  const images = album.images.map((img) => {
    if (albumImageExists(album.id, img.id)) {
      return { ...img, fileUrl: albumImageFileUrl(album.id, img.id) };
    }
    const next: AlbumImage = { id: img.id, name: img.name, addedAt: img.addedAt };
    return next;
  });
  return { ...album, images };
}

function stripAlbumImagesForPersist(album: Album): Album {
  return {
    ...stripAlbumCoverUrlForPersist(album),
    images: album.images.map((img) => ({
      id: img.id,
      name: img.name,
      addedAt: img.addedAt,
    })),
  };
}

export function listAlbums(): Album[] {
  const dir = albumsDir();
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  const albums: Album[] = [];
  for (const file of files) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      const normalized = normalizeAlbum(raw);
      if (!normalized) continue;
      const pruned = pruneMissingTracks(normalized);
      if (pruned.trackIds.length !== normalized.trackIds.length) {
        saveAlbum(pruned);
      }
      albums.push(attachAlbumImageUrls(attachAlbumCoverUrl(pruned)));
    } catch {
      /* skip corrupt */
    }
  }
  return albums.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function loadAlbum(id: string): Album | null {
  const file = albumFile(id);
  if (!fs.existsSync(file)) return null;
  try {
    const normalized = normalizeAlbum(JSON.parse(fs.readFileSync(file, 'utf8')));
    if (!normalized) return null;
    return attachAlbumImageUrls(attachAlbumCoverUrl(pruneMissingTracks(normalized)));
  } catch {
    return null;
  }
}

export function saveAlbum(album: Album): Album {
  const normalized = normalizeAlbum(album) ?? createAlbum(album);
  const next: Album = {
    ...normalized,
    title: normalized.title.trim() || 'Untitled Album',
    updatedAt: new Date().toISOString(),
    trackIds: [...new Set(normalized.trackIds.filter(Boolean))],
    images: normalized.images,
  };
  const toDisk = stripAlbumImagesForPersist(next);
  fs.writeFileSync(albumFile(next.id), JSON.stringify(toDisk, null, 2), 'utf8');
  return attachAlbumImageUrls(attachAlbumCoverUrl(next));
}

export function deleteAlbum(id: string): { ok: boolean } {
  const file = albumFile(id);
  if (!fs.existsSync(file)) return { ok: false };
  fs.unlinkSync(file);
  deleteAlbumCover(id);
  deleteAlbumImagesFolder(id);
  return { ok: true };
}

function sanitizeImageName(name: string): string {
  const cleaned = name.replace(/[^\w\s.-]+/g, '').trim().replace(/\s+/g, '-');
  return cleaned.slice(0, 80) || 'image';
}

/** Persist a new booklet/photo image and append metadata on the album. */
export function addAlbumImage(
  albumId: string,
  jpegBase64: string,
  nameHint?: string,
): Album {
  const album = loadAlbum(albumId);
  if (!album) throw new Error('Album not found');
  const id = crypto.randomUUID();
  writeAlbumImageJpeg(albumId, id, jpegBase64);
  const stem = sanitizeImageName(
    (nameHint ?? 'image').replace(/\.[^.]+$/, ''),
  );
  const image: AlbumImage = {
    id,
    name: stem,
    addedAt: new Date().toISOString(),
  };
  return saveAlbum({
    ...album,
    images: [...album.images, image],
  });
}

export function removeAlbumImage(albumId: string, imageId: string): Album {
  const album = loadAlbum(albumId);
  if (!album) throw new Error('Album not found');
  deleteAlbumImage(albumId, imageId);
  return saveAlbum({
    ...album,
    images: album.images.filter((img) => img.id !== imageId),
  });
}

/** Remove a generation id from every album's track list. */
export function removeGenerationFromAlbums(generationId: string): void {
  if (!generationId) return;
  for (const album of listAlbums()) {
    if (!album.trackIds.includes(generationId)) continue;
    saveAlbum({
      ...album,
      trackIds: album.trackIds.filter((id) => id !== generationId),
    });
  }
}

/** When a song is deleted, drop all of its takes from albums. */
export function removeSongGenerationsFromAlbums(songId: string): void {
  if (!songId) return;
  const ids = new Set(
    readGenerationIndex()
      .filter((g) => g.songId === songId || (!g.songId && g.patternId === songId))
      .map((g) => g.id),
  );
  if (!ids.size) return;
  for (const album of listAlbums()) {
    const next = album.trackIds.filter((id) => !ids.has(id));
    if (next.length === album.trackIds.length) continue;
    saveAlbum({ ...album, trackIds: next });
  }
}
