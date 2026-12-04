import { t } from "../i18n";
import { files } from "./files";
import { catalog, original, update } from "./catalog";
import { locateCover } from "./epubCover";
import type { Book, Format, EpubCover } from "../model";
function localizedText(value: unknown): string {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return "";
  const locale = catalog.get().prefs.locale;
  const labels = value as Record<string, unknown>;
  return (
    [
      labels[locale],
      labels[locale.split("-")[0]],
      labels.en,
      ...Object.values(labels),
    ].find((v): v is string => typeof v === "string") ?? ""
  );
}
const bookFormats = new Map<string, Format>([
  ["epub", "EPUB"],
  ["pdf", "PDF"],
  ["md", "MD"],
  ["markdown", "MD"],
]);
export const bookExtensions = [...bookFormats.keys()];

export function format(name: string): Format | undefined {
  const dot = name.lastIndexOf(".");
  return dot < 0
    ? undefined
    : bookFormats.get(name.slice(dot + 1).toLowerCase());
}

export async function pickDesktopBooks(): Promise<File[]> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const paths = await open({
    title: t("import.choose"),
    filters: [{ name: "EPUB, PDF, Markdown", extensions: bookExtensions }],
    multiple: true,
    fileAccessMode: "scoped",
  });
  const selected: File[] = [];
  if (!paths) return selected;
  const { basename } = await import("@tauri-apps/api/path");
  const { readFile } = await import("@tauri-apps/plugin-fs");
  for (const path of paths) {
    const name = await basename(path);
    selected.push(new File([await readFile(path)], name, { lastModified: 0 }));
  }
  return selected;
}
async function prepareBooks(pending: File[], folder: string) {
  const entries: Book[] = [];
  for (const file of pending) {
    const type = format(file.name);
    if (!type || !file.size) throw new Error(t("error.importFormat"));
    const authorSeparator = catalog.get().prefs.locale === "en" ? ", " : "、";
    let title = file.name.replace(/\.[^.]+$/, ""),
      author = "",
      cover: EpubCover | undefined;
    if (type === "EPUB") {
      const { openEpub } = await import("../reader/foliate");
      const book = await openEpub(file);
      try {
        title = localizedText(book.metadata.title) || title;
        author = [book.metadata.author ?? []]
          .flat()
          .map((a) => (typeof a === "string" ? a : localizedText(a.name)))
          .filter(Boolean)
          .join(authorSeparator);
        cover = await locateCover(file, book);
      } finally {
        book.destroy?.();
      }
    } else if (type === "MD") {
      const { markdownTitle } = await import("./markdownTitle");
      title = markdownTitle(await file.text()) || title;
    } else if (type === "PDF") {
      const signature = await file.slice(0, 1024).text();
      if (!signature.includes("%PDF-"))
        throw new Error(t("error.pdfHeader", { name: file.name }));
    }
    const key = await files.put(file);
    if (type === "PDF") {
      const { pdfImportInfo } = await import("../reader/pdf");
      const cached = await files.pdfCoverUrl(key).catch(() => null);
      // A password or an unavailable thumbnail must not block import.
      const info = await pdfImportInfo(file, !cached).catch(() => null);
      author = info?.authors.join(authorSeparator) ?? "";
      if (info?.cover)
        await files.savePdfCover(key, info.cover).catch(() => {});
    }
    entries.push({
      id: key,
      object: key,
      cover,
      filename: file.name,
      title,
      en: file.name,
      author,
      type,
      style: "imported",
      folder,
      readAt: 0,
      added: Date.now(),
      progress: 0,
      chapter: "",
      size:
        file.size >= 1048576
          ? (file.size / 1048576).toFixed(1) + " MB"
          : Math.ceil(file.size / 1024) + " KB",
      pinned: false,
    });
  }
  return entries;
}
export async function importBooks(pending: File[], folder: string) {
  let added = 0;
  const entries = await prepareBooks(pending, folder);
  await update(
    (s) => {
      const books = new Map(s.books.map((b) => [b.id, b]));
      for (const entry of entries) {
        const old = books.get(entry.id);
        if (old && old.deleteAfter === undefined) continue;
        books.set(entry.id, entry);
        added++;
      }
      return { books: [...books.values()] };
    },
    { ids: entries.map((book) => book.id) },
  );
  return added;
}
export async function saveFile(name: string, blob: Blob) {
  const { save } = await import("@tauri-apps/plugin-dialog");
  const path = await save({ defaultPath: name.replace(/[/\\:]/g, "_") });
  if (!path) return false;
  const { writeFile } = await import("@tauri-apps/plugin-fs");
  await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
  return true;
}
export async function exportBooks(books: Book[]) {
  if (books.length === 1)
    return saveFile(books[0].filename, await original(books[0]));
  const { zipSync } = await import("fflate");
  const entries: Record<string, Uint8Array> = {};
  for (const b of books)
    entries[b.id + "/" + b.filename.replace(/[/\\]/g, "_")] = new Uint8Array(
      await (await original(b)).arrayBuffer(),
    );
  return saveFile(
    "hearthread-books.zip",
    new Blob([new Uint8Array(zipSync(entries, { level: 0 }))]),
  );
}
