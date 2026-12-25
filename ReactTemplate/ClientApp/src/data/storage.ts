// --------------------------------------------------------- storage
// Where uploaded file BYTES live. AppData carries attachment
// metadata only (src/domain/types.ts, Attachment); the bytes sit
// behind this small adapter, keyed by the attachment row's id,
// so a host can swap the demo store for a real backend (disk,
// blob storage, a documents service) without the UI, the hooks,
// or the metadata flow noticing — the same one-module-knows
// rule the DataSource applies to data (PATTERNS.md pattern (d)).
//
// The seam is deliberately bytes-only: naming, listing, and
// removing attachment ROWS is the DataSource's job, through the
// ordinary mutation path; this adapter never sees metadata.

/** Byte storage for attachment content, keyed by attachment id. */
export interface AttachmentStorage {
  /** Store (or replace) the bytes for one attachment. */
  put(id: number, blob: Blob): Promise<void>;
  /** The stored bytes, or null when this store holds none for
   * the id (never uploaded here, or already removed). */
  get(id: number): Promise<Blob | null>;
  /** Drop the bytes for one attachment. Removing an id the
   * store does not hold is not an error. */
  remove(id: number): Promise<void>;
}

/** The demo implementation: an in-memory Map, used by
 * LocalSeedSource. Bytes live for the session only — a page
 * reload loses them, exactly like the local source's edits
 * (a reload re-seeds). Nothing is written to localStorage or
 * any other persistent browser store, so redux-persist's
 * layout envelope and the query cache never carry file
 * payloads, however large the uploads get. */
export class MemoryAttachmentStorage implements AttachmentStorage {
  private readonly blobs = new Map<number, Blob>();

  async put(id: number, blob: Blob): Promise<void> {
    this.blobs.set(id, blob);
  }

  async get(id: number): Promise<Blob | null> {
    return this.blobs.get(id) ?? null;
  }

  async remove(id: number): Promise<void> {
    this.blobs.delete(id);
  }
}
