import { t } from "../i18n";
import { files, type Batch, type Selection, type Overview } from "./files";
import {
  defaults,
  type Catalog,
  type Book,
  type BookMetadata,
  type ReadingState,
  type Preferences,
} from "../model";
import edition from "../library/edition.json";
const listeners = new Set<() => void>();
export interface LibraryState extends Overview {
  prefs: Preferences;
  revision: number;
}
let snapshot: LibraryState = {
  prefs: defaults,
  folders: [],
  version: 0,
  revision: 0,
  nextDeletion: null,
  lastDeletion: null,
  deletionCount: 0,
};
export async function loadCatalog(booksChanged = true) {
  const state = await files.overview();
  snapshot = {
    ...state,
    prefs: { ...defaults, ...state.prefs },
    revision: snapshot.revision + Number(booksChanged),
  };
  listeners.forEach((f) => f());
}
export const catalog = {
  get: () => snapshot,
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};
let tail = Promise.resolve();
export function withCatalog<T>(work: () => Promise<T>) {
  const job = tail.then(work);
  tail = job.then(
    () => {},
    () => {},
  );
  return job;
}
async function commitBatch(batch: Batch) {
  try {
    return await files.commit(batch);
  } catch (error) {
    await loadCatalog();
    throw error;
  }
}
function metadata(b: Book): BookMetadata {
  const {
    id,
    title,
    en,
    author,
    type,
    folder,
    style,
    size,
    pinned,
    added,
    filename,
    object,
    cover,
    deleteAfter,
  } = b;
  return {
    id,
    title,
    en,
    author,
    type,
    folder,
    style,
    size,
    pinned,
    added,
    filename,
    object,
    cover,
    deleteAfter,
  };
}
function reading(b: Book): ReadingState {
  const { progress, chapter, sectionIndex, location, readAt } = b;
  return { progress, chapter, sectionIndex, location, readAt };
}
export function update(
  edit: (current: Catalog) => Partial<Catalog> | Promise<Partial<Catalog>>,
  selection?: Selection,
) {
  return withCatalog(async () => {
    const rows = selection ? await files.select(selection) : [];
    const current = {
      books: rows,
      prefs: snapshot.prefs,
      folders: snapshot.folders,
    };
    const next = await edit(current);
    const batch: Batch = {};
    if (next.books) {
      const previous = new Map(rows.map((row) => [row.id, row]));
      for (const book of next.books) {
        const old = previous.get(book.id);
        if (book === old) continue;
        const fields = metadata(book),
          position = reading(book);
        if (!old || JSON.stringify(metadata(old)) !== JSON.stringify(fields))
          (batch.books ??= []).push({
            book: fields,
            expected: old?.bookVersion ?? 0,
          });
        if (!old || JSON.stringify(reading(old)) !== JSON.stringify(position))
          (batch.reading ??= []).push({
            id: book.id,
            reading: position,
            expected: old?.readingVersion ?? 0,
          });
      }
    }
    if (next.folders || next.prefs)
      batch.config = {
        folders: next.folders ?? current.folders,
        prefs: next.prefs ?? current.prefs,
        version: snapshot.version,
      };
    if (!Object.keys(batch).length) return;
    await commitBatch(batch);
    await loadCatalog(!!(batch.books || batch.reading));
  });
}
export const patchPrefs = (patch: Partial<Preferences>) =>
  update((s) => ({ prefs: { ...s.prefs, ...patch } }));
export const patchBooks = (ids: string[], patch: Partial<Book>) =>
  update(
    (s) => ({
      books: s.books.map((b) => ({ ...b, ...patch })),
    }),
    { ids },
  );
function writeFolders(folders: string[], collection?: Batch["collection"]) {
  return commitBatch({
    config: { folders, prefs: snapshot.prefs, version: snapshot.version },
    collection,
  });
}
export function saveCollection(previous: string, name: string) {
  return withCatalog(async () => {
    const folders = snapshot.folders;
    if (!name.trim()) throw new Error(t("error.folderName"));
    if (previous && !folders.includes(previous))
      throw new Error(t("error.folderMissing"));
    if (previous === name) return;
    if (folders.includes(name)) throw new Error(t("error.folderExists"));
    await writeFolders(
      previous
        ? folders.map((f) => (f === previous ? name : f))
        : [...folders, name],
      previous ? { from: previous, to: name } : undefined,
    );
    await loadCatalog(!!previous);
  });
}
export function removeCollection(name: string) {
  return withCatalog(async () => {
    const index = snapshot.folders.indexOf(name);
    if (!name || index < 0) return;
    const members = await writeFolders(
      snapshot.folders.filter((f) => f !== name),
      { from: name, to: "" },
    );
    await loadCatalog();
    return () =>
      withCatalog(async () => {
        const folders = snapshot.folders.slice();
        if (!folders.includes(name)) folders.splice(index, 0, name);
        await writeFolders(folders, { members, from: "", to: name });
        await loadCatalog();
      });
  });
}
export async function bookSource(book: Book) {
  if (book.object) return files.url(book.object);
  if (!edition.some((b) => b.style === book.style && b.type === book.type))
    throw new Error(t("error.source"));
  return {
    url: "/samples/" + book.style + "." + book.type.toLowerCase(),
    release() {},
  };
}
export async function original(book: Book) {
  const source = await bookSource(book);
  try {
    const r = await fetch(source.url);
    if (!r.ok) throw new Error(t("error.readOriginal"));
    return await r.blob();
  } finally {
    source.release();
  }
}
