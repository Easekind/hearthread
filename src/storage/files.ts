import type {
  Book,
  BookMetadata,
  ReadingState,
  Preferences,
  Catalog,
} from "../model";
import { nativeError } from "../i18n";
import {
  invoke as tauriInvoke,
  type InvokeArgs,
  convertFileSrc,
} from "@tauri-apps/api/core";
export interface LibraryLocation {
  label: string;
  open?: () => Promise<void>;
}
export interface BookRow extends Book {
  bookVersion: number;
  readingVersion: number;
}
export interface Config {
  prefs: Partial<Preferences>;
  folders: string[];
  version: number;
}
export interface Overview extends Config {
  nextDeletion: number | null;
  lastDeletion: number | null;
  deletionCount: number;
}
export type Selection = { ids: string[] } | { deadline: number };
export interface BookQuery {
  folder: string;
  search: string;
  sort: Preferences["sort"];
  locale: Preferences["locale"];
  offset: number;
  limit: number;
}
export interface BookPage {
  books: BookRow[];
  total: number;
}
export interface Batch {
  books?: { book: BookMetadata; expected: number }[];
  reading?: { id: string; reading: ReadingState; expected: number }[];
  config?: Config;
  collection?: { from: string; to: string; members?: string[] };
}
export interface LibraryFiles {
  overview(): Promise<Overview>;
  select(selection: Selection): Promise<BookRow[]>;
  query(query: BookQuery): Promise<BookPage>;
  coverBytes(id: string): Promise<Uint8Array<ArrayBuffer>>;
  pdfCoverUrl(digest: string): Promise<string | null>;
  savePdfCover(digest: string, pixels: ImageData): Promise<string>;
  snapshot(): Promise<ArrayBuffer>;
  inspectSnapshot(
    database: Uint8Array,
  ): Promise<Omit<Catalog, "prefs"> & Config>;
  commit(batch: Batch): Promise<string[]>;
  purgeDeleted(now: number): Promise<void>;
  put(blob: Blob): Promise<string>;
  url(key: string): Promise<{ url: string; release(): void }>;
  location(): Promise<LibraryLocation>;
}
async function invoke<T>(
  command: string,
  args?: InvokeArgs,
  options?: Parameters<typeof tauriInvoke>[2],
): Promise<T> {
  try {
    return await tauriInvoke<T>(command, args, options);
  } catch (error) {
    throw nativeError(error);
  }
}
export const files: LibraryFiles = {
  overview: () => invoke("library_overview"),
  select: (selection) => invoke("select_books", { selection }),
  query: (query) => invoke("query_books", { query }),
  async coverBytes(id) {
    // WebViews using the message bridge can deliver raw IPC bytes as a number array.
    return new Uint8Array(
      await invoke<ArrayBuffer | number[]>("cover_bytes", { id }),
    );
  },
  async pdfCoverUrl(digest) {
    const path = await invoke<string | null>("pdf_cover_path", { digest });
    return path ? convertFileSrc(path) : null;
  },
  async savePdfCover(digest, { data, width, height }) {
    const path = await invoke<string>(
      "cache_pdf_cover",
      new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
      {
        headers: {
          "x-digest": digest,
          "x-width": String(width),
          "x-height": String(height),
        },
      },
    );
    return convertFileSrc(path);
  },
  snapshot: () => invoke("catalog_snapshot"),
  inspectSnapshot: (database) => invoke("inspect_snapshot", database),
  commit: (batch) => invoke("commit", { batch }),
  purgeDeleted: (now) => invoke("purge_deleted", { now }),
  async put(blob) {
    const id = await invoke<number>("begin_object", { size: blob.size });
    try {
      const chunk = 2 * 1024 * 1024;
      for (let offset = 0; offset < blob.size; offset += chunk) {
        const bytes = await blob.slice(offset, offset + chunk).arrayBuffer();
        await invoke("append_object", bytes, {
          headers: { "x-upload": String(id), "x-offset": String(offset) },
        });
      }
      return await invoke<string>("finish_object", { id });
    } catch (e) {
      await invoke("cancel_object", { id });
      throw e;
    }
  },
  async url(digest) {
    return {
      url: convertFileSrc(await invoke<string>("object_path", { digest })),
      release() {},
    };
  },
  async location() {
    const { path, canOpen } = await invoke<{ path: string; canOpen: boolean }>(
      "library_location",
    );
    return {
      label: path,
      open: canOpen
        ? async () => {
            const { openPath } = await import("@tauri-apps/plugin-opener");
            await openPath(path);
          }
        : undefined,
    };
  },
};
