import { t } from "../i18n";
import { CollectionPicker } from "./CollectionPicker";
import { chapterLabel, readingPercent } from "./labels";
import { useShelfPage, pageSize } from "./useShelfPage";
import { files } from "../storage/files";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Book, Catalog } from "../model";
import { Cover, Icon, Menu, Select, Tool } from "../ui/controls";
import { patchPrefs } from "../storage/catalog";
export type Action = "import" | "rename" | "move" | "delete" | "export";
export interface ShelfProps {
  data: Pick<Catalog, "prefs" | "folders"> & { revision: number };
  enabled: boolean;
  query: string;
  clear: () => void;
  folder: string;
  setFolder: (v: string) => void;
  saveFolder: (previous: string, name: string) => Promise<void>;
  removeFolder: (name: string) => Promise<void>;
  open: (b: Book) => void;
  action: (kind: Action, books?: Book[]) => void;
}
export function Shelf({
  data,
  enabled,
  query,
  clear,
  folder,
  setFolder,
  saveFolder,
  removeFolder,
  open,
  action,
}: ShelfProps) {
  const [selected, setSelected] = useState(""),
    [batch, setBatch] = useState(false),
    [checked, check] = useState<Book[]>([]);
  const { prefs } = data;
  const sorts = {
    recent: t("sort.recent"),
    added: t("sort.added"),
    title: t("sort.title"),
  };
  const list = prefs.view === "list" || batch;
  const { result, setPage, marker, error, loading, reload } = useShelfPage(
    { folder, search: query, sort: prefs.sort, locale: prefs.locale },
    list,
    data.revision,
    enabled,
  );
  const { books: items = [], total = 0, page = 0 } = result ?? {};
  const scrollArea = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    scrollArea.current?.scrollTo(0, 0);
  }, [result?.search, result?.folder, result?.list, result?.sort, page]);
  const selectionKey = JSON.stringify([query, folder, batch, list]);
  const [previousSelection, setPreviousSelection] = useState(selectionKey);
  if (previousSelection !== selectionKey) {
    setPreviousSelection(selectionKey);
    check([]);
  }
  const checkedRef = useRef(checked);
  checkedRef.current = checked;
  useEffect(() => {
    const ids = checkedRef.current.map((book) => book.id);
    if (!ids.length) return;
    let live = true;
    files
      .select({ ids })
      .then((rows) => {
        if (!live) return;
        const matches = new Map(
          rows
            .filter((b) => !b.deleteAfter && (!folder || b.folder === folder))
            .map((b) => [b.id, b]),
        );
        const requested = new Set(ids);
        check((previous) =>
          previous.flatMap((b) =>
            requested.has(b.id) ? (matches.get(b.id) ?? []) : b,
          ),
        );
      })
      .catch((error) =>
        window.dispatchEvent(
          new CustomEvent("storage-error", { detail: String(error) }),
        ),
      );
    return () => {
      live = false;
    };
  }, [data.revision, folder]);
  const current = items.find((b) => b.id === selected) ?? items[0];
  const chapter = current && chapterLabel(current);
  const percent = current && readingPercent(current);
  function step(delta: number) {
    if (items.length)
      setSelected(
        items[(items.indexOf(current) + delta + items.length) % items.length]
          .id,
      );
  }
  const selectedBooks = checked;
  const ids = new Set(checked.map((book) => book.id));
  const pageSelected =
    items.length > 0 && items.every((book) => ids.has(book.id));
  function toggle(book: Book) {
    check((prior) =>
      prior.some((b) => b.id === book.id)
        ? prior.filter((b) => b.id !== book.id)
        : [...prior, book],
    );
  }
  function menu(b: Book) {
    return (
      <Menu
        label={t("book.actions", { title: b.title })}
        trigger={
          <button
            type="button"
            className="icon-button"
            data-book-menu={b.id}
            aria-label={t("book.more", { title: b.title })}
          >
            <Icon name="more" />
          </button>
        }
        options={[
          { label: t("book.open"), icon: "book", run: () => open(b) },
          ...(
            [
              ["rename", "edit", t("action.rename")],
              ["move", "moveBook", t("dialog.move")],
              ["export", "exportBook", t("book.export")],
              ["delete", "trash", t("action.delete")],
            ] as const
          ).map(([kind, icon, label]) => ({
            label,
            icon,
            run: () => action(kind, [b]),
            danger: kind === "delete",
            divider: kind === "rename" || kind === "delete",
          })),
        ]}
      />
    );
  }
  return (
    <>
      <header className="studio-heading">
        <div className="heading-name">
          <h1>{query ? t("library.results") : t("library.heading")}</h1>
          <span>{t("library.count", { count: total })}</span>
        </div>
        <div className="view-switch" aria-label={t("library.view")}>
          {(["grid", "list"] as const).map((v) => (
            <button
              key={v}
              className={list === (v === "list") ? "active" : ""}
              aria-pressed={list === (v === "list")}
              onClick={() => {
                setBatch(false);
                void patchPrefs({ view: v });
              }}
            >
              <Icon name={v} />
              {v === "grid" ? t("view.grid") : t("view.list")}
            </button>
          ))}
        </div>
      </header>
      <div className="wall-toolbar library-tools">
        <span className="toolbar-summary" title={query || undefined}>
          {query ? t("library.query", { query }) : ""}
        </span>
        <div className="library-tool-actions">
          <CollectionPicker
            id="collection-filter"
            label={t("library.filter")}
            names={data.folders}
            value={folder}
            change={(name) => {
              setFolder(name);
              check([]);
            }}
            save={saveFolder}
            remove={async (name) => {
              await removeFolder(name);
              if (name === folder) check([]);
            }}
          />
          <Select
            label={t("library.sort")}
            value={prefs.sort}
            options={sorts}
            icon="sort"
            change={(v) => void patchPrefs({ sort: v as keyof typeof sorts })}
          />
          {!batch && (
            <button
              className="tool-trigger manage-library"
              onClick={() => {
                setBatch(true);
                check([]);
              }}
            >
              <Icon name="manage" />
              {t("library.manage")}
            </button>
          )}
        </div>
      </div>
      {batch && (
        <section className="selection-bar" aria-label={t("library.batch")}>
          <div className="selection-state">
            <button
              disabled={loading || !items.length}
              onClick={() =>
                check((prior) =>
                  pageSelected
                    ? prior.filter(
                        (b) => !items.some((item) => item.id === b.id),
                      )
                    : [...prior, ...items.filter((b) => !ids.has(b.id))],
                )
              }
            >
              {total > pageSize
                ? t(pageSelected ? "selection.clearPage" : "selection.page")
                : t(pageSelected ? "selection.clear" : "selection.all")}
            </button>
            <span>{t("selection.count", { count: selectedBooks.length })}</span>
          </div>
          <div className="selection-ops">
            {(
              [
                ["move", "moveBook", t("action.move")],
                ["export", "exportBook", t("action.export")],
                ["delete", "trash", t("action.delete")],
              ] as const
            ).map(([kind, symbol, title]) => (
              <button
                key={kind}
                disabled={!selectedBooks.length}
                onClick={() => action(kind, selectedBooks)}
              >
                <Icon name={symbol} />
                {title}
              </button>
            ))}
          </div>
          <button className="finish-selection" onClick={() => setBatch(false)}>
            {t("action.done")}
          </button>
        </section>
      )}
      <div className="shelf-scroll" ref={scrollArea}>
        {error ? (
          <div role="alert">
            {error}{" "}
            <button className="button" onClick={reload}>
              {t("action.retry")}
            </button>
          </div>
        ) : !result ? null : !items.length ? (
          <section className="empty library-empty">
            <span className="empty-symbol">
              <Icon
                name={
                  result.search
                    ? "search"
                    : result.folder
                      ? "folder"
                      : "library"
                }
              />
            </span>
            <h2
              className={result.folder ? "collection-empty-title" : undefined}
              title={result.folder || undefined}
            >
              {result.search
                ? t("library.noResults")
                : result.folder
                  ? t("collection.empty", { name: result.folder })
                  : t("library.empty")}
            </h2>
            <p>
              {result.search ? t("library.trySearch") : t("library.importHint")}
            </p>
            <button
              className="button"
              onClick={() => (result.search ? clear() : action("import"))}
            >
              {result.search ? t("search.clear") : t("library.import")}
            </button>
          </section>
        ) : result.list ? (
          <table className="list-view" inert={batch && loading}>
            <thead>
              <tr>
                {[
                  t("book.titleAuthor"),
                  t("book.format"),
                  t("book.progress"),
                  t("book.size"),
                  "",
                ].map((h, i) => (
                  <th className={i === 2 || i === 3 ? "num" : ""} key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((b) => (
                <tr
                  key={b.id}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("button,input"))
                      return;
                    if (batch) toggle(b);
                    else open(b);
                  }}
                >
                  <td>
                    <div className="title-cell">
                      {batch && (
                        <input
                          type="checkbox"
                          checked={ids.has(b.id)}
                          aria-label={t("book.select", { title: b.title })}
                          onChange={() => toggle(b)}
                        />
                      )}
                      <div className="mini-cover">
                        <Cover book={b} />
                      </div>
                      <button
                        data-open={b.id}
                        onClick={() => (batch ? toggle(b) : open(b))}
                      >
                        <div className="list-book-title">{b.title}</div>
                        <small>
                          {b.object
                            ? b.author
                            : b.author.replace(" / 示例文档", "")}
                          <span className="mobile-format"> / {b.type}</span>
                        </small>
                      </button>
                    </div>
                  </td>
                  <td className="muted">{b.type}</td>
                  <td className="num">
                    {readingPercent(b) ?? t("book.unread")}
                  </td>
                  <td className="num muted">{b.size}</td>
                  <td>{!batch && menu(b)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <section className="book-wall" aria-label={t("library.wall")}>
            {items.map((b) => (
              <article
                className={"wall-item " + (b === current ? "is-selected" : "")}
                key={b.id}
                data-wall-id={b.id}
              >
                <button
                  className="wall-select space-book"
                  data-focus-book={b.id}
                  aria-label={t("book.select", { title: b.title })}
                  aria-pressed={b === current}
                  onClick={() => setSelected(b.id)}
                  onDoubleClick={() => open(b)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      open(b);
                    }
                    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                      e.preventDefault();
                      const next =
                        items[
                          (items.indexOf(b) +
                            (e.key === "ArrowRight" ? 1 : -1) +
                            items.length) %
                            items.length
                        ];
                      setSelected(next.id);
                      document
                        .querySelector<HTMLButtonElement>(
                          '[data-focus-book="' + next.id + '"]',
                        )
                        ?.focus();
                    }
                  }}
                >
                  <div className="wall-scene">
                    <div className="wall-object">
                      <div className="wall-paper" aria-hidden="true" />
                      <Cover book={b} />
                    </div>
                    <span className="wall-selected">
                      <Icon name="check" /> {t("selection.selected")}
                    </span>
                  </div>
                  <span className="wall-title" title={b.title}>
                    {b.title}
                  </span>
                  <span className="wall-author" title={b.author}>
                    {b.object ? b.author : b.author.replace(" / 示例文档", "")}
                  </span>
                </button>
                <div className="wall-meta">
                  <span>{b.type}</span>
                  <span>{readingPercent(b) ?? t("book.unread")}</span>
                  {menu(b)}
                </div>
              </article>
            ))}
          </section>
        )}
        {!list && <div ref={marker} aria-hidden="true" />}
      </div>
      {!error && result?.list && total > pageSize && (
        <nav
          className="library-pagination"
          aria-label={t("library.pagination")}
        >
          <button
            className="tool-trigger"
            disabled={loading || page === 0}
            onClick={() => setPage(page - 1)}
          >
            {t("library.previousPage")}
          </button>
          <span aria-live="polite">
            {`${page + 1} / ${Math.ceil(total / pageSize)}`}
          </span>
          <button
            className="tool-trigger"
            disabled={loading || (page + 1) * pageSize >= total}
            onClick={() => setPage(page + 1)}
          >
            {t("library.nextPage")}
          </button>
        </nav>
      )}
      {!error && result && !result.list && current && (
        <footer className="reading-dock" aria-label={t("library.current")}>
          <div className="dock-book">
            <div className="mini-cover dock-cover">
              <Cover book={current} />
            </div>
            <div>
              <strong title={current.title}>{current.title}</strong>
              <span>
                {percent
                  ? t("book.percent", { percent })
                  : t("book.notStarted")}
                <span className="dock-chapter" title={chapter || undefined}>
                  {chapter && " / " + chapter}
                </span>
              </span>
            </div>
          </div>
          <div className="dock-controls">
            <Tool
              label={t("book.previous")}
              symbol="previous"
              onClick={() => step(-1)}
            />
            <Tool
              label={t("book.next")}
              symbol="next"
              onClick={() => step(1)}
            />
            <button
              className="button primary read-button"
              onClick={() => open(current)}
            >
              {percent ? t("book.resume") : t("book.start")}
              <Icon name="arrow" />
            </button>
          </div>
        </footer>
      )}
    </>
  );
}
