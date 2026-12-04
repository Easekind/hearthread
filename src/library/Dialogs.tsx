import { isTauri } from "@tauri-apps/api/core";
import { t } from "../i18n";
import { type ReactNode, useRef, useState } from "react";
import { CollectionPicker } from "./CollectionPicker";
import type { Action } from "./Shelf";
import type { Book, Catalog } from "../model";
import { Button, Icon, Modal, Tool } from "../ui/controls";
import { deleteBooks, undoBookDeletion } from "../storage/deletion";
import { patchBooks } from "../storage/catalog";
import {
  bookExtensions,
  format,
  importBooks,
  pickDesktopBooks,
} from "../storage/transfer";
import type { Notify } from "../ui/Toast";
export function LibraryDialog({
  toast,
  kind,
  books,
  data,
  folder,
  close,
  saveFolder,
  removeFolder,
  afterImport,
  notify,
}: {
  toast: ReactNode;
  kind: Action;
  books: Book[];
  data: Pick<Catalog, "prefs" | "folders">;
  folder: string;
  close: () => void;
  saveFolder: (previous: string, name: string) => Promise<void>;
  removeFolder: (name: string) => Promise<(() => Promise<void>) | undefined>;
  afterImport: (folder: string) => void;
  notify: Notify;
}) {
  const [name, setName] = useState(
    kind === "rename" ? (books[0]?.title ?? "") : "",
  );
  const [target, setTarget] = useState(
      kind === "move" && books.length === 1 ? books[0].folder : folder,
    ),
    [queue, setQueue] = useState<File[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [over, setOver] = useState(false);
  const destinationRow = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const ready = queue.filter((file) => format(file.name) && file.size);
  const title = {
    import: t("library.import"),
    rename: t("dialog.rename"),
    move: t("dialog.move"),
    delete: t("dialog.delete"),
    export: t("dialog.export"),
  }[kind];
  function stage(files: FileList | File[] | null) {
    if (!files) return;
    const selected = Array.from(files);
    setQueue((q) => [
      ...q,
      ...selected.filter(
        (f) =>
          !q.some(
            (o) =>
              o.name === f.name &&
              o.size === f.size &&
              o.lastModified === f.lastModified,
          ),
      ),
    ]);
  }
  async function chooseBooks() {
    if (!isTauri() || /Android|Mobile/i.test(navigator.userAgent)) {
      input.current?.click();
      return;
    }
    setBusy(true);
    setError("");
    try {
      stage(await pickDesktopBooks());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function changeDestinationCollection(change: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await change();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (destinationRow.current) setError(message);
      else notify(message);
    } finally {
      setBusy(false);
      requestAnimationFrame(() =>
        destinationRow.current
          ?.querySelector<HTMLButtonElement>("button")
          ?.focus({ preventScroll: true }),
      );
    }
  }
  function deleteDestination(name: string) {
    return changeDestinationCollection(async () => {
      const restore = await removeFolder(name);
      if (!restore) return;
      const wasTarget = target === name;
      if (wasTarget) setTarget("");
      notify(t("notice.folderDeleted", { name }), () =>
        changeDestinationCollection(async () => {
          await restore();
          if (wasTarget) setTarget((current) => current || name);
        }),
      );
    });
  }
  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const ids = books.map((b) => b.id);
      if (kind === "import") {
        const n = await importBooks(ready, target);
        afterImport(target);
        notify(
          t("notice.imported", { count: n }) +
            (n < ready.length ? t("import.duplicate") : ""),
        );
      }
      if (kind === "move") {
        await patchBooks(ids, { folder: target });
        notify(
          t("notice.moved", {
            count: ids.length,
            name: target || t("library.allCollections"),
          }),
        );
      }
      if (kind === "rename") {
        if (!name.trim()) throw new Error(t("error.bookTitle"));
        await patchBooks(ids, { title: name.trim() });
      }
      if (kind === "delete") {
        const deadline = await deleteBooks(ids);
        notify(
          t("notice.deleted", { count: ids.length }),
          () => undoBookDeletion(deadline),
          deadline,
        );
      }
      close();
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  }
  const confirmLabel = {
    import: ready.length
      ? t("import.confirm", { count: ready.length })
      : t("library.import"),
    move: t("action.move"),
    rename: t("action.save"),
    delete: t("delete.confirm", { count: books.length }),
    export: t("action.export"),
  }[kind];
  const destinationLabel =
    kind === "import" ? t("import.collection") : t("dialog.destination");
  const destination = (
    <div className="destination" ref={destinationRow}>
      <Icon name="folder" />
      <span>{destinationLabel}</span>
      <CollectionPicker
        id={kind === "import" ? "import-folder" : "move-folder"}
        label={destinationLabel}
        names={data.folders}
        disabled={busy}
        value={target}
        change={setTarget}
        save={saveFolder}
        remove={deleteDestination}
      />
    </div>
  );
  return (
    <Modal
      toast={toast}
      title={title}
      close={() => {
        if (!busy) close();
      }}
      footer={
        <>
          <Button disabled={busy} onClick={close}>
            {t("action.cancel")}
          </Button>
          <Button
            variant={kind === "delete" ? "destructive" : "primary"}
            disabled={
              busy ||
              (kind === "import" && !ready.length) ||
              (kind === "rename" && !name.trim())
            }
            onClick={confirm}
          >
            {busy ? t("action.saving") : confirmLabel}
          </Button>
        </>
      }
    >
      {kind === "import" ? (
        <div
          className="import-workbench"
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            stage(e.dataTransfer.files);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
        >
          <input
            type="file"
            ref={input}
            id="import-files"
            accept={[
              ...bookExtensions.map((ext) => "." + ext),
              "application/epub+zip",
              "application/pdf",
              "text/markdown",
            ].join(",")}
            multiple
            hidden
            onChange={(e) => {
              stage(e.target.files);
              e.target.value = "";
            }}
          />
          <button
            className={"file-drop " + (over ? "over" : "")}
            disabled={busy}
            onClick={chooseBooks}
          >
            <span className="drop-symbol">
              <Icon name="importBook" />
            </span>
            <strong>{t("import.choose")}</strong>
            <span>{t("import.drop")}</span>
          </button>
          {queue.length > 0 && (
            <div className="file-review">
              <p className="queue-status" role="status">
                {t("import.ready", { count: ready.length })}
                {queue.length > ready.length
                  ? t("import.skipped", { count: queue.length - ready.length })
                  : ""}
              </p>
              <ul aria-label={t("import.files")}>
                {queue.map((f, i) => (
                  <li key={i}>
                    <Icon name="file" />
                    <span className="file-name">{f.name}</span>
                    <small>
                      {!f.size
                        ? t("import.empty")
                        : (format(f.name) ?? t("import.unsupported"))}
                    </small>
                    <Tool
                      label={t("import.remove", { name: f.name })}
                      symbol="close"
                      onClick={() =>
                        setQueue((q) => q.filter((_, n) => n !== i))
                      }
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {destination}
        </div>
      ) : kind === "rename" ? (
        <>
          <label className="dialog-field">
            {t("dialog.bookName")}
            <input
              className="field-input"
              autoFocus
              maxLength={120}
              value={name}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (!e.nativeEvent.isComposing && e.key === "Enter")
                  void confirm();
              }}
            />
          </label>
          <p className="dialog-note">{t("dialog.renameHint")}</p>
        </>
      ) : (
        <>
          <ul className="dialog-books" aria-label={t("dialog.selected")}>
            {books.map((b) => (
              <li key={b.id}>
                <Icon name="book" />
                <span>{b.title}</span>
                <small>{b.type}</small>
              </li>
            ))}
          </ul>
          {kind === "move" ? (
            destination
          ) : (
            <p className="dialog-note">{t("dialog.undoHint")}</p>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}
