import fs from 'node:fs';
import path from 'node:path';
import { app, nativeImage } from 'electron';

const SCHEMA = 'mytunes';

export function coversDir(): string {
  const dir = path.join(app.getPath('userData'), 'covers');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getCoverPath(songId: string): string {
  return path.join(coversDir(), `${songId}.jpg`);
}

export function coverExists(songId: string): boolean {
  return Boolean(songId) && fs.existsSync(getCoverPath(songId));
}

export function coverFileUrl(songId: string): string {
  return `${SCHEMA}://cover/${songId}`;
}

/** Attach runtime cover URL when a file exists; never persist this field to disk. */
export function attachCoverUrl<T extends { id: string; coverFileUrl?: string }>(song: T): T {
  if (coverExists(song.id)) {
    song.coverFileUrl = coverFileUrl(song.id);
  } else {
    delete song.coverFileUrl;
  }
  return song;
}

/** Strip runtime-only cover URL before writing song.json. */
export function stripCoverUrlForPersist<T extends { coverFileUrl?: string }>(song: T): T {
  const next = { ...song };
  delete next.coverFileUrl;
  return next;
}

export function deleteCover(songId: string): void {
  const file = getCoverPath(songId);
  if (fs.existsSync(file)) {
    fs.unlinkSync(file);
  }
}

export function copyCover(fromSongId: string, toSongId: string): boolean {
  if (!fromSongId || !toSongId || fromSongId === toSongId) return false;
  const src = getCoverPath(fromSongId);
  if (!fs.existsSync(src)) return false;
  fs.copyFileSync(src, getCoverPath(toSongId));
  return true;
}

/**
 * Write JPEG bytes (raw or base64, with or without data-URL prefix) as the song cover.
 * Non-JPEG images are re-encoded via Electron nativeImage.
 */
export function writeCoverJpeg(songId: string, jpegBase64OrBytes: string | Buffer): string {
  if (!songId) throw new Error('Song id required');
  let buf: Buffer;
  if (Buffer.isBuffer(jpegBase64OrBytes)) {
    buf = jpegBase64OrBytes;
  } else {
    const raw = String(jpegBase64OrBytes ?? '');
    const b64 = raw.includes(',') ? raw.slice(raw.indexOf(',') + 1) : raw;
    buf = Buffer.from(b64, 'base64');
  }
  if (!buf.length) throw new Error('Empty cover image');

  // Ensure JPEG output (accept PNG/WebP via nativeImage).
  const img = nativeImage.createFromBuffer(buf);
  if (img.isEmpty()) {
    throw new Error('Could not decode cover image');
  }
  const jpeg = img.toJPEG(90);
  const dest = getCoverPath(songId);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, jpeg);
  return dest;
}

/** Read cover bytes for packing into a .tune archive, or null if missing. */
export function readCoverBytes(songId: string): Buffer | null {
  const file = getCoverPath(songId);
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file);
}

/* ── Album covers ───────────────────────────────────────────────────── */

export function albumCoversDir(): string {
  const dir = path.join(app.getPath('userData'), 'album-covers');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getAlbumCoverPath(albumId: string): string {
  return path.join(albumCoversDir(), `${albumId}.jpg`);
}

export function albumCoverExists(albumId: string): boolean {
  return Boolean(albumId) && fs.existsSync(getAlbumCoverPath(albumId));
}

export function albumCoverFileUrl(albumId: string): string {
  return `${SCHEMA}://album-cover/${albumId}`;
}

export function attachAlbumCoverUrl<T extends { id: string; coverFileUrl?: string }>(album: T): T {
  if (albumCoverExists(album.id)) {
    album.coverFileUrl = albumCoverFileUrl(album.id);
  } else {
    delete album.coverFileUrl;
  }
  return album;
}

export function stripAlbumCoverUrlForPersist<T extends { coverFileUrl?: string }>(album: T): T {
  const next = { ...album };
  delete next.coverFileUrl;
  return next;
}

export function deleteAlbumCover(albumId: string): void {
  const file = getAlbumCoverPath(albumId);
  if (fs.existsSync(file)) {
    fs.unlinkSync(file);
  }
}

export function writeAlbumCoverJpeg(albumId: string, jpegBase64OrBytes: string | Buffer): string {
  if (!albumId) throw new Error('Album id required');
  let buf: Buffer;
  if (Buffer.isBuffer(jpegBase64OrBytes)) {
    buf = jpegBase64OrBytes;
  } else {
    const raw = String(jpegBase64OrBytes ?? '');
    const b64 = raw.includes(',') ? raw.slice(raw.indexOf(',') + 1) : raw;
    buf = Buffer.from(b64, 'base64');
  }
  if (!buf.length) throw new Error('Empty cover image');

  const img = nativeImage.createFromBuffer(buf);
  if (img.isEmpty()) {
    throw new Error('Could not decode cover image');
  }
  const jpeg = img.toJPEG(90);
  const dest = getAlbumCoverPath(albumId);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, jpeg);
  return dest;
}

/** Read album cover bytes for packing into an album zip, or null if missing. */
export function readAlbumCoverBytes(albumId: string): Buffer | null {
  const file = getAlbumCoverPath(albumId);
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file);
}

/* ── Album extra images (booklet / photos) ───────────────────────────── */

const ALBUM_IMAGE_MAX_EDGE = 2048;

export function albumImagesDir(albumId: string): string {
  const dir = path.join(app.getPath('userData'), 'album-images', albumId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getAlbumImagePath(albumId: string, imageId: string): string {
  return path.join(albumImagesDir(albumId), `${imageId}.jpg`);
}

export function albumImageExists(albumId: string, imageId: string): boolean {
  return Boolean(albumId && imageId) && fs.existsSync(getAlbumImagePath(albumId, imageId));
}

export function albumImageFileUrl(albumId: string, imageId: string): string {
  return `${SCHEMA}://album-image/${albumId}/${imageId}`;
}

function decodeImageBuffer(jpegBase64OrBytes: string | Buffer): Buffer {
  let buf: Buffer;
  if (Buffer.isBuffer(jpegBase64OrBytes)) {
    buf = jpegBase64OrBytes;
  } else {
    const raw = String(jpegBase64OrBytes ?? '');
    const b64 = raw.includes(',') ? raw.slice(raw.indexOf(',') + 1) : raw;
    buf = Buffer.from(b64, 'base64');
  }
  if (!buf.length) throw new Error('Empty image');
  return buf;
}

/**
 * Write an album booklet/photo image as JPEG (longest edge capped).
 * Preserves aspect ratio — not square-cropped like album covers.
 */
export function writeAlbumImageJpeg(
  albumId: string,
  imageId: string,
  jpegBase64OrBytes: string | Buffer,
): string {
  if (!albumId) throw new Error('Album id required');
  if (!imageId) throw new Error('Image id required');
  const buf = decodeImageBuffer(jpegBase64OrBytes);
  let img = nativeImage.createFromBuffer(buf);
  if (img.isEmpty()) {
    throw new Error('Could not decode image');
  }
  const { width, height } = img.getSize();
  const longest = Math.max(width, height);
  if (longest > ALBUM_IMAGE_MAX_EDGE) {
    const scale = ALBUM_IMAGE_MAX_EDGE / longest;
    img = img.resize({
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
      quality: 'best',
    });
  }
  const jpeg = img.toJPEG(90);
  const dest = getAlbumImagePath(albumId, imageId);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, jpeg);
  return dest;
}

export function readAlbumImageBytes(albumId: string, imageId: string): Buffer | null {
  const file = getAlbumImagePath(albumId, imageId);
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file);
}

export function deleteAlbumImage(albumId: string, imageId: string): void {
  const file = getAlbumImagePath(albumId, imageId);
  if (fs.existsSync(file)) {
    fs.unlinkSync(file);
  }
}

/** Remove the whole album-images/{albumId}/ folder (on album delete). */
export function deleteAlbumImagesFolder(albumId: string): void {
  if (!albumId) return;
  const dir = path.join(app.getPath('userData'), 'album-images', albumId);
  if (!fs.existsSync(dir)) return;
  fs.rmSync(dir, { recursive: true, force: true });
}
