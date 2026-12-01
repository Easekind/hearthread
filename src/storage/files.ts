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
export interface Row {
  key: string;
  value: string;
  version: number;
}
export interface Change {
  key: string;
  value: string;
  expected: number;
}
/** Keys and revisions are portable. Native file paths never enter book records. */
export interface LibraryFiles {
  records(): Promise<Row[]>;
  snapshot(): Promise<ArrayBuffer>;
  snapshotRecords(database: Uint8Array): Promise<Row[]>;
  commit(changes: Change[]): Promise<void>;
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
  records: () => invoke("catalog"),
  snapshot: () => invoke("catalog_snapshot"),
  snapshotRecords: (database) => invoke("snapshot_records", database),
  commit: (changes) => invoke("commit", { changes }),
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
