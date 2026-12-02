import { t } from "../i18n";
import { useRef, useState } from "react";
import { CollectionPicker } from "./CollectionPicker";
import type { Action } from "./Shelf";
import type { Book, Catalog } from "../model";
import { Button, Icon, Modal, Tool } from "../ui/controls";
import { patchBooks } from "../storage/catalog";
import { format, importBooks } from "../storage/transfer";
export type Notify = (
  message: string,
  undo?: () => void | Promise<void>,
) => void;
export function LibraryDialog({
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
  kind: Action;
  books: Book[];
  data: Catalog;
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
  const [target, setTarget] = useState(folder),
    [queue, setQueue] = useState<File[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [over, setOver] = useState(false);
  const [removal, setRemoval] = useState<{
    name: string;
    undo: () => Promise<void>;
  } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const ready = queue.filter((file) => format(file.name) && file.size);
  const title = {
    import: t("library.import"),
    rename: t("dialog.rename"),
    move: t("dialog.move"),
    delete: t("dialog.delete"),
    export: t("dialog.export"),
  }[kind];
  function stage(files: FileList | null) {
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
  async function changeImportCollection(change: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await change();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      requestAnimationFrame(() =>
        document
          .getElementById("import-folder")
          ?.focus({ preventScroll: true }),
      );
    }
  }
  function deleteDestination(name: string) {
    return changeImportCollection(async () => {
      const restore = await removeFolder(name);
      if (!restore) return;
      const wasTarget = target === name;
      if (wasTarget) setTarget("");
      setRemoval({
        name,
        undo: async () => {
          await restore();
          if (wasTarget) setTarget((current) => current || name);
          setRemoval(null);
        },
      });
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
      if (kind === "move") await patchBooks(ids, { folder: target });
      if (kind === "rename") {
        if (!name.trim()) throw new Error(t("error.bookTitle"));
        await patchBooks(ids, { title: name.trim() });
      }
      if (kind === "delete") {
        await patchBooks(ids, { deleted: true });
        notify(t("notice.deleted", { count: ids.length }), () =>
          patchBooks(ids, { deleted: false }),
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
    <div className="destination">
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
        remove={kind === "import" ? deleteDestination : undefined}
      />
    </div>
  );
  return (
    <Modal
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
            accept=".epub,.pdf,.md,.markdown"
            multiple
            hidden
            onChange={(e) => {
              stage(e.target.files);
              e.target.value = "";
            }}
          />
          <button
            className={"file-drop " + (over ? "over" : "")}
            onClick={() => input.current?.click()}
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
          {removal && (
            <div className="collection-removal" role="status">
              <span
                className="collection-notice"
                title={t("notice.folderDeleted", { name: removal.name })}
              >
                {t("notice.folderDeleted", { name: removal.name })}
              </span>
              <Button
                disabled={busy}
                onClick={() => void changeImportCollection(removal.undo)}
              >
                {t("action.undo")}
              </Button>
            </div>
          )}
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
