export const UNFILED_FOLDER_ID = '';

export interface VersionFolder {
  id: string;
  name: string;
}

/** Per-song folder names and ordered membership for takes. */
export interface SongVersionLayout {
  songId: string;
  folders: VersionFolder[];
  /**
   * Ordered generation ids keyed by folder id.
   * The empty-string key is the unfiled / Inbox group.
   */
  membership: Record<string, string[]>;
}

export function emptyVersionLayout(songId: string): SongVersionLayout {
  return {
    songId,
    folders: [],
    membership: { [UNFILED_FOLDER_ID]: [] },
  };
}

export function normalizeVersionLayout(raw: unknown, songId: string): SongVersionLayout {
  const layout = emptyVersionLayout(songId);
  if (!raw || typeof raw !== 'object') return layout;
  const source = raw as Partial<SongVersionLayout>;
  if (Array.isArray(source.folders)) {
    for (const folder of source.folders) {
      if (!folder || typeof folder !== 'object') continue;
      if (typeof folder.id !== 'string' || !folder.id) continue;
      if (typeof folder.name !== 'string') continue;
      layout.folders.push({ id: folder.id, name: folder.name.trim() || 'Folder' });
    }
  }
  if (source.membership && typeof source.membership === 'object') {
    for (const [key, value] of Object.entries(source.membership)) {
      if (!Array.isArray(value)) continue;
      layout.membership[key] = value.filter((id): id is string => typeof id === 'string' && !!id);
    }
  }
  if (!layout.membership[UNFILED_FOLDER_ID]) {
    layout.membership[UNFILED_FOLDER_ID] = [];
  }
  return layout;
}

/** Keep every known take in exactly one folder; new takes land at the top of Inbox. */
export function syncMembership(
  layout: SongVersionLayout,
  generationIds: readonly string[],
): SongVersionLayout {
  const known = new Set(generationIds);
  const placed = new Set<string>();
  const next: Record<string, string[]> = { [UNFILED_FOLDER_ID]: [] };

  for (const folder of layout.folders) {
    next[folder.id] = [];
  }

  for (const [folderId, ids] of Object.entries(layout.membership)) {
    if (folderId !== UNFILED_FOLDER_ID && !layout.folders.some((f) => f.id === folderId)) {
      // Orphan folder → dump into Inbox, preserving relative order.
      for (const id of ids) {
        if (!known.has(id) || placed.has(id)) continue;
        next[UNFILED_FOLDER_ID]!.push(id);
        placed.add(id);
      }
      continue;
    }
    const bucket = next[folderId] ?? (next[folderId] = []);
    for (const id of ids) {
      if (!known.has(id) || placed.has(id)) continue;
      bucket.push(id);
      placed.add(id);
    }
  }

  const newcomers = generationIds.filter((id) => !placed.has(id));
  next[UNFILED_FOLDER_ID] = [...newcomers, ...(next[UNFILED_FOLDER_ID] ?? [])];

  return { ...layout, membership: next };
}

export function moveGeneration(
  layout: SongVersionLayout,
  generationId: string,
  targetFolderId: string,
  beforeId?: string | null,
): SongVersionLayout {
  const membership: Record<string, string[]> = {};
  for (const [key, ids] of Object.entries(layout.membership)) {
    membership[key] = ids.filter((id) => id !== generationId);
  }
  if (
    targetFolderId !== UNFILED_FOLDER_ID &&
    !layout.folders.some((f) => f.id === targetFolderId)
  ) {
    targetFolderId = UNFILED_FOLDER_ID;
  }
  const bucket = membership[targetFolderId] ?? (membership[targetFolderId] = []);
  const insertAt = beforeId && bucket.includes(beforeId) ? bucket.indexOf(beforeId) : bucket.length;
  bucket.splice(insertAt, 0, generationId);
  return { ...layout, membership };
}
