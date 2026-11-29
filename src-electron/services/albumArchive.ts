import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { loadAlbum } from './albumStore';
import { readAlbumCoverBytes, readAlbumImageBytes, readCoverBytes } from './coverStore';
import {
  findGenerationById,
  getDeliveryAudioPath,
  getFreshMasterAudioPath,
} from './generationStore';
import { loadSong } from './songStore';

export interface ExportAlbumZipResult {
  path: string;
  trackCount: number;
  skippedTracks: number;
  imageCount: number;
  songArtCount: number;
  hasCover: boolean;
}

function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[^\w\s.-]+/g, '')
    .trim()
    .replace(/\s+/g, '-');
  return cleaned.slice(0, 80) || 'untitled';
}

function padIndex(n: number): string {
  return String(n).padStart(2, '0');
}

export function defaultAlbumExportFilename(title: string): string {
  return `${sanitizeFilename(title)}.zip`;
}

/** Pack album tracks (ordered MP3s), cover, extra images, and song art into a ZIP. */
export async function exportAlbumZip(
  albumId: string,
  destPath: string,
): Promise<ExportAlbumZipResult> {
  const album = loadAlbum(albumId);
  if (!album) throw new Error('Album not found');

  const zip = new JSZip();
  const tracklistLines: string[] = [
    `Album: ${album.title}`,
    `Exported: ${new Date().toISOString()}`,
    '',
    'Tracks:',
  ];

  let trackCount = 0;
  let skippedTracks = 0;
  let trackOrdinal = 0;
  const usedTrackNames = new Set<string>();

  for (const generationId of album.trackIds) {
    trackOrdinal += 1;
    const gen = findGenerationById(generationId);
    const title = gen?.patternName?.trim() || `Track ${trackOrdinal}`;
    const baseName = sanitizeFilename(title);
    let fileStem = `${padIndex(trackOrdinal)} - ${baseName}`;
    if (usedTrackNames.has(fileStem.toLowerCase())) {
      fileStem = `${fileStem}-${generationId.slice(0, 8)}`;
    }
    usedTrackNames.add(fileStem.toLowerCase());

    const audio = getDeliveryAudioPath(generationId);
    const mastered = Boolean(getFreshMasterAudioPath(generationId));
    if (!audio || !fs.existsSync(audio)) {
      skippedTracks += 1;
      tracklistLines.push(`  ${padIndex(trackOrdinal)}. ${title}  [MISSING AUDIO]`);
      continue;
    }

    const zipPath = `tracks/${fileStem}.mp3`;
    zip.file(zipPath, fs.readFileSync(audio));
    trackCount += 1;
    tracklistLines.push(
      `  ${padIndex(trackOrdinal)}. ${title}${mastered ? ' (master)' : ''}  → ${zipPath}`,
    );
  }

  const coverBytes = readAlbumCoverBytes(albumId);
  const hasCover = Boolean(coverBytes);
  if (coverBytes) {
    zip.file('cover.jpg', coverBytes);
  }

  tracklistLines.push('');
  tracklistLines.push('Images:');
  if (hasCover) {
    tracklistLines.push('  cover.jpg  (album cover)');
  }

  let imageCount = 0;
  album.images.forEach((img, index) => {
    const bytes = readAlbumImageBytes(albumId, img.id);
    if (!bytes) return;
    const stem = sanitizeFilename(img.name || `image-${index + 1}`);
    const zipPath = `images/${padIndex(index + 1)}-${stem}.jpg`;
    zip.file(zipPath, bytes);
    imageCount += 1;
    tracklistLines.push(`  ${zipPath}`);
  });

  const songArtNames = new Set<string>();
  let songArtCount = 0;
  tracklistLines.push('');
  tracklistLines.push('Song art:');

  for (const generationId of album.trackIds) {
    const gen = findGenerationById(generationId);
    if (!gen) continue;
    const songId = gen.songId || gen.patternId;
    if (!songId) continue;
    const cover = readCoverBytes(songId);
    if (!cover) continue;

    const song = loadSong(songId);
    const artName = sanitizeFilename(song?.name || gen.patternName || songId);
    const zipName = `${artName}.jpg`;
    if (songArtNames.has(zipName.toLowerCase())) {
      // Already packed this song's cover (or name collision).
      continue;
    }
    songArtNames.add(zipName.toLowerCase());
    const zipPath = `art/${zipName}`;
    zip.file(zipPath, cover);
    songArtCount += 1;
    tracklistLines.push(`  ${zipPath}`);
  }

  if (!hasCover && imageCount === 0 && songArtCount === 0) {
    tracklistLines.push('  (none)');
  }

  zip.file('tracklist.txt', tracklistLines.join('\n') + '\n');

  const buf = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
  });
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, buf);

  return {
    path: destPath,
    trackCount,
    skippedTracks,
    imageCount,
    songArtCount,
    hasCover,
  };
}
