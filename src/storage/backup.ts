import { t, locales } from "../i18n";
import { zipSync, unzipSync } from "fflate";
import { z } from "zod";
import { files } from "./files";
import { update, withCatalog } from "./catalog";
import { saveFile } from "./transfer";
import { defaults, themeOptions, type Catalog } from "../model";
import { isSystemFont, typeLimits } from "../reader/typography";
import edition from "../library/edition.json";
const snapshotName = "library.sqlite3";
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const text = z.string(),
  numeric = z.number().finite();
const book = z
  .object({
    id: text,
    title: text,
    en: text,
    author: text,
    type: z.enum(["EPUB", "PDF", "MD"]),
    folder: text,
    style: text,
    progress: numeric.min(0).max(100),
    chapter: text,
    sectionIndex: z.number().int().nonnegative().optional(),
    size: text,
    pinned: z.boolean(),
    readAt: numeric,
    added: numeric,
    filename: text,
    object: digest.optional(),
    cover: z
      .object({
        offset: z.number().int().nonnegative(),
        compressedSize: z.number().int().positive(),
        size: z.number().int().positive(),
        method: z.union([z.literal(0), z.literal(8)]),
        mediaType: z.enum([
          "image/jpeg",
          "image/png",
          "image/webp",
          "image/gif",
        ]),
      })
      .optional(),
    location: text.optional(),
  })
  .refine((b) =>
    b.object
      ? b.id === b.object && b.style === "imported"
      : edition.some(
          (sample) =>
            String(sample.id) === b.id &&
            sample.style === b.style &&
            sample.type === b.type,
        ),
  );
const schema = z.object({
  books: z.array(book),
  folders: z.array(text),
  prefs: z
    .object({
      locale: z.enum(locales).default(defaults.locale),
      theme: z.enum(themeOptions),
      paper: z.enum(themeOptions),
      pageLayout: z.enum(["single", "double"]).default(defaults.pageLayout),
      size: numeric.min(typeLimits.size.min).max(typeLimits.size.max),
      leading: numeric.min(typeLimits.leading.min).max(typeLimits.leading.max),
      fontCategory: z.enum(["serif", "sans"]),
      fontFamily: text,
      view: z.enum(["grid", "list"]),
      sort: z.enum(["recent", "added", "title"]),
      customFont: digest.optional(),
    })
    .refine(
      (p) =>
        p.fontFamily === "default" ||
        (p.fontFamily === "custom" && !!p.customFont) ||
        isSystemFont(p.fontCategory, p.fontFamily),
    ),
});
const keys = (s: Catalog) =>
  new Set(
    [...s.books.map((b) => b.object), s.prefs.customFont].filter(
      (key): key is string => !!key,
    ),
  );
async function backupEntries() {
  const database = new Uint8Array(await files.snapshot());
  const data = await files.inspectSnapshot(database);
  const snapshot = { ...data, prefs: { ...defaults, ...data.prefs } };
  const entries: Record<string, Uint8Array> = { [snapshotName]: database };
  for (const key of keys(snapshot)) {
    const object = await files.url(key);
    try {
      const res = await fetch(object.url);
      if (!res.ok) throw new Error(t("error.backupRead"));
      entries["objects/" + key] = new Uint8Array(await res.arrayBuffer());
    } finally {
      object.release();
    }
  }
  return entries;
}
export async function backup() {
  const entries = await withCatalog(backupEntries);
  return saveFile(
    "hearthread-backup.zip",
    new Blob([new Uint8Array(zipSync(entries, { level: 0 }))]),
  );
}
export async function restore(file: File) {
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) =>
      f.name === snapshotName || /^objects\/[a-f0-9]{64}$/.test(f.name),
  });
  const database = entries[snapshotName];
  if (!database) throw new Error(t("error.backupDatabase"));
  const data = await files.inspectSnapshot(database);
  const snapshot = schema.parse({
    ...data,
    prefs: { ...defaults, ...data.prefs },
  });
  await update(
    async (s) => {
      for (const key of keys(snapshot)) {
        const bytes = entries["objects/" + key];
        if (
          !bytes ||
          (await files.put(new Blob([new Uint8Array(bytes)]))) !== key
        )
          throw new Error(t("error.verify"));
      }
      return {
        books: snapshot.books,
        folders: [...new Set([...s.folders, ...snapshot.folders])],
        prefs: { ...defaults, ...snapshot.prefs },
      };
    },
    { ids: snapshot.books.map((book) => book.id) },
  );
}
