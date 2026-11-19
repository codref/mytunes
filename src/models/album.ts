export interface AlbumImage {
  id: string;
  /** Original filename stem used for display / zip naming. */
  name: string;
  addedAt: string;
  /**
   * Runtime-only URL (`mytunes://album-image/{albumId}/{imageId}`).
   * Not persisted — presence is inferred from the album-images/ file.
   */
  fileUrl?: string;
}

export interface Album {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  /** Ordered frozen (or released) generation ids — album tracks are takes, not whole songs. */
  trackIds: string[];
  /** Extra booklet / photo images (separate from the square album cover). */
  images: AlbumImage[];
  /**
   * Runtime-only URL for the album cover (`mytunes://album-cover/{id}`).
   * Not persisted in album.json — presence is inferred from the album-covers/ file.
   */
  coverFileUrl?: string;
}

export function createAlbum(partial?: Partial<Album> & { title?: string }): Album {
  const now = new Date().toISOString();
  return {
    id: partial?.id ?? crypto.randomUUID(),
    title: (partial?.title ?? 'Untitled Album').trim() || 'Untitled Album',
    createdAt: partial?.createdAt ?? now,
    updatedAt: partial?.updatedAt ?? now,
    trackIds: Array.isArray(partial?.trackIds) ? [...partial.trackIds] : [],
    images: Array.isArray(partial?.images) ? partial.images.map(stripImageFileUrl) : [],
  };
}

function stripImageFileUrl(image: AlbumImage): AlbumImage {
  const next: AlbumImage = {
    id: image.id,
    name: image.name,
    addedAt: image.addedAt,
  };
  return next;
}

function normalizeAlbumImage(raw: unknown): AlbumImage | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Partial<AlbumImage>;
  if (!source.id || typeof source.id !== 'string') return null;
  const name =
    typeof source.name === 'string' && source.name.trim()
      ? source.name.trim()
      : 'image';
  const addedAt =
    typeof source.addedAt === 'string' && source.addedAt
      ? source.addedAt
      : new Date().toISOString();
  return { id: source.id, name, addedAt };
}

export function normalizeAlbum(raw: unknown): Album | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as Partial<Album>;
  if (!source.id || typeof source.id !== 'string') return null;
  const title =
    typeof source.title === 'string' && source.title.trim()
      ? source.title.trim()
      : 'Untitled Album';
  const now = new Date().toISOString();
  const trackIds = Array.isArray(source.trackIds)
    ? source.trackIds.filter((id): id is string => typeof id === 'string' && Boolean(id))
    : [];
  const images = Array.isArray(source.images)
    ? source.images
        .map(normalizeAlbumImage)
        .filter((img): img is AlbumImage => Boolean(img))
    : [];
  return {
    id: source.id,
    title,
    createdAt: typeof source.createdAt === 'string' ? source.createdAt : now,
    updatedAt: typeof source.updatedAt === 'string' ? source.updatedAt : now,
    trackIds: [...new Set(trackIds)],
    images,
  };
}
