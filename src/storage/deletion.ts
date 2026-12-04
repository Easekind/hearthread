import {
  catalog,
  loadCatalog,
  patchBooks,
  update,
  withCatalog,
} from "./catalog";
import { files } from "./files";

const undoDuration = 8000;

export async function deleteBooks(ids: string[]) {
  const deadline = Date.now() + undoDuration;
  await patchBooks(ids, { deleteAfter: deadline });
  return deadline;
}
export async function undoBookDeletion(deadline: number) {
  if (Date.now() >= deadline) return;
  await update(
    ({ books }) => ({
      books: books.map((book) => ({ ...book, deleteAfter: undefined })),
    }),
    { deadline },
  );
}

export function startDeletionCleanup() {
  let timer: ReturnType<typeof setTimeout>,
    busy = false,
    retryAt = 0;
  function schedule() {
    clearTimeout(timer);
    if (busy) return;
    const next = catalog.get().nextDeletion;
    if (next !== null)
      timer = setTimeout(
        clean,
        Math.max(0, Math.max(next, retryAt) - Date.now()),
      );
  }
  async function clean() {
    busy = true;
    try {
      await withCatalog(async () => {
        await files.purgeDeleted(Date.now());
        await loadCatalog();
      });
      retryAt = 0;
    } catch (error) {
      if (!retryAt)
        window.dispatchEvent(
          new CustomEvent("storage-error", { detail: String(error) }),
        );
      retryAt = Date.now() + 5000;
    } finally {
      busy = false;
      schedule();
    }
  }
  catalog.subscribe(schedule);
  document.addEventListener("visibilitychange", schedule);
  schedule();
}
