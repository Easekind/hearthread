import { t } from "./i18n";
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  catalog,
  patchBooks,
  patchPrefs,
  removeCollection,
  saveCollection,
} from "./storage/catalog";
import { useResolvedTheme } from "./ui/useResolvedTheme";
import { Brand, Icon, Tool, useObjectUrl } from "./ui/controls";
import { Shelf, type Action } from "./library/Shelf";
import { LibraryDialog, type Notify } from "./library/Dialogs";
import type { Book } from "./model";
import { exportBooks } from "./storage/transfer";
const Reader = lazy(() => import("./reader/Reader")),
  Settings = lazy(() =>
    import("./ui/Settings").then((m) => ({ default: m.Settings })),
  );
const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
export default function App() {
  const data = useSyncExternalStore(catalog.subscribe, catalog.get);
  const [hash, setHash] = useState(() => location.hash.slice(1)),
    [query, setQuery] = useState(
      () => new URL(location.href).searchParams.get("q") ?? "",
    ),
    [folder, setFolder] = useState("");
  const [compact, setCompact] = useState(false),
    [mobile, setMobile] = useState(false),
    [drawerSize, setDrawerSize] = useState(
      () => matchMedia("(max-width:900px)").matches,
    );
  const [dialog, setDialog] = useState<{ kind: Action; books: Book[] } | null>(
      null,
    ),
    [notice, setNotice] = useState<{
      text: string;
      undo?: () => void | Promise<void>;
    } | null>(null);
  const search = useRef<HTMLInputElement>(null),
    composingSearch = useRef(false),
    searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    returnTo = useRef<HTMLElement | null>(null),
    noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const active = hash.startsWith("read-")
      ? data.books.find((b) => b.id === hash.slice(5) && !b.deleted)
      : undefined,
    settings = hash === "settings",
    layer = !!active || settings;
  const notify: Notify = useCallback((text, undo) => {
    clearTimeout(noticeTimer.current);
    setNotice({ text, undo });
  }, []);
  useEffect(() => {
    if (!notice) return;
    let remaining = notice.undo ? 8000 : 4500,
      start = 0;
    const node = document.querySelector<HTMLElement>(".toast")!;
    const stop = () => {
      clearTimeout(noticeTimer.current);
      if (start) remaining -= performance.now() - start;
      start = 0;
    };
    const resume = () => {
      stop();
      if (document.hidden || node.matches(":focus-within,:hover")) return;
      start = performance.now();
      noticeTimer.current = setTimeout(() => setNotice(null), remaining);
    };
    const visibility = () => (document.hidden ? stop() : resume());
    const blur = () => queueMicrotask(resume);
    resume();
    node.addEventListener("mouseenter", stop);
    node.addEventListener("mouseleave", resume);
    node.addEventListener("focusin", stop);
    node.addEventListener("focusout", blur);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      stop();
      node.removeEventListener("mouseenter", stop);
      node.removeEventListener("mouseleave", resume);
      node.removeEventListener("focusin", stop);
      node.removeEventListener("focusout", blur);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [notice]);
  const close = useCallback(() => {
    history.replaceState(null, "", "#library");
    setHash("library");
    requestAnimationFrame(() =>
      returnTo.current?.focus({ preventScroll: true }),
    );
  }, []);
  function route(next: string) {
    returnTo.current = document.activeElement as HTMLElement;
    setMobile(false);
    location.hash = next;
    setHash(next);
  }
  useEffect(() => {
    const sync = () => setHash(location.hash.slice(1));
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  useEffect(() => {
    const media = matchMedia("(max-width:900px)");
    const change = () => {
      setDrawerSize(media.matches);
      setMobile(false);
    };
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  const theme = useResolvedTheme(data.prefs.theme);
  useLayoutEffect(() => {
    document.body.className = [
      theme === "light" ? "" : "theme-" + theme,
      layer ? "has-library-layer" : "",
    ].join(" ");
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute(
        "content",
        getComputedStyle(document.body)
          .getPropertyValue("--color-paper")
          .trim(),
      );
  }, [layer, theme]);
  const font = useObjectUrl(data.prefs.customFont);
  useEffect(() => {
    if (!font) return;
    let live = true;
    const face = new FontFace("UserReading", 'url("' + font + '")');
    face
      .load()
      .then((f) => {
        if (live) document.fonts.add(f);
      })
      .catch((e) => notify(String(e)));
    return () => {
      live = false;
      document.fonts.delete(face);
    };
  }, [font, notify]);
  useEffect(() => {
    const u = new URL(location.href);
    if (query) u.searchParams.set("q", query);
    else u.searchParams.delete("q");
    history.replaceState(null, "", u);
  }, [query]);
  useEffect(() => () => clearTimeout(searchTimer.current), []);
  function updateSearch(value: string) {
    clearTimeout(searchTimer.current);
    if (value) searchTimer.current = setTimeout(() => setQuery(value), 200);
    else setQuery("");
  }
  function clearSearch() {
    composingSearch.current = false;
    if (search.current) search.current.value = "";
    updateSearch("");
  }
  function open(b: Book) {
    if (
      document.documentElement.dataset.input !== "keyboard" &&
      !matchMedia("(prefers-reduced-motion:reduce)").matches
    ) {
      const jacket = document.querySelector(
        '[data-focus-book="' + b.id + '"] .book-cover',
      );
      jacket?.animate(
        [
          { transform: getComputedStyle(jacket).transform },
          { transform: "perspective(850px) rotateY(-58deg)" },
        ],
        { duration: 300, easing: "ease-out" },
      );
    }
    void patchBooks([b.id], { readAt: Date.now() });
    route("read-" + b.id);
  }
  async function saveFolder(previous: string, name: string) {
    await saveCollection(previous, name);
    if (previous)
      setFolder((current) => (current === previous ? name : current));
  }
  async function removeFolder(name: string) {
    const undo = await removeCollection(name);
    if (!undo) return;
    setFolder((current) => (current === name ? "" : current));
    return async () => {
      await undo();
      if (folder === name) setFolder((current) => current || name);
    };
  }
  function action(kind: Action, books: Book[] = []) {
    if (kind === "export") {
      void exportBooks(books).catch((e) => notify(String(e)));
      return;
    }
    setDialog({ kind, books });
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (layer || dialog || e.isComposing) return;
      if (
        (e.ctrlKey || e.metaKey) &&
        ["k", "o"].includes(e.key.toLowerCase())
      ) {
        e.preventDefault();
        if (e.key.toLowerCase() === "k") search.current?.focus();
        else action("import");
      }
      if (e.key === "Escape") {
        setMobile(false);
        if (document.activeElement === search.current) clearSearch();
      }
    }
    const markKeyboard = () => {
      document.documentElement.dataset.input = "keyboard";
    };
    const pointer = () => {
      if (document.documentElement.dataset.input !== "pointer")
        document.documentElement.dataset.input = "pointer";
    };
    const error = (e: PromiseRejectionEvent) => {
      notify(String(e.reason));
      e.preventDefault();
    };
    const storage = (e: Event) => notify((e as CustomEvent).detail);
    window.addEventListener("keydown", key);
    window.addEventListener("keydown", markKeyboard, true);
    window.addEventListener("pointerdown", pointer, true);
    window.addEventListener("pointermove", pointer, true);
    window.addEventListener("unhandledrejection", error);
    window.addEventListener("storage-error", storage);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keydown", markKeyboard, true);
      window.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("pointermove", pointer, true);
      window.removeEventListener("unhandledrejection", error);
      window.removeEventListener("storage-error", storage);
    };
  }, [layer, dialog, notify]);
  function home() {
    setMobile(false);
    setFolder("");
    clearSearch();
    void patchPrefs({ view: "grid" });
    window.scrollTo(0, 0);
  }
  const toggle = () =>
      drawerSize ? setMobile((v) => !v) : setCompact((v) => !v),
    expanded = drawerSize ? mobile : !compact,
    label = expanded ? t("nav.collapse") : t("nav.expand");
  return (
    <>
      <div className="app-root" id="app">
        <div
          className={
            "studio " +
            (compact ? "nav-compact " : "") +
            (mobile ? "nav-open" : "")
          }
          inert={layer || !!dialog}
        >
          <aside
            className="studio-nav"
            id="library-nav"
            aria-label={t("nav.library")}
            role={mobile ? "dialog" : undefined}
            aria-modal={mobile || undefined}
          >
            <button
              className="studio-brand"
              aria-label={t("nav.home")}
              onClick={home}
            >
              <Brand />
            </button>
            {mobile && (
              <Tool
                className="icon-button nav-close"
                label={t("nav.close")}
                symbol="close"
                onClick={toggle}
              />
            )}
            <div className="nav-main">
              <nav aria-label={t("nav.sections")}>
                <button
                  className="nav-item is-current"
                  aria-current="page"
                  title={t("library.title")}
                  onClick={home}
                >
                  <Icon name="library" />
                  <span>{t("library.title")}</span>
                </button>
              </nav>
            </div>
            <div className="nav-bottom">
              <button
                className="nav-item"
                title={t("settings.title")}
                onClick={() => route("settings")}
              >
                <Icon name="settings" />
                <span>{t("settings.title")}</span>
              </button>
            </div>
          </aside>
          {mobile && (
            <button
              className="nav-scrim"
              aria-label={t("nav.close")}
              onClick={toggle}
            />
          )}
          <div className="studio-workspace" inert={mobile}>
            <header className="studio-topbar">
              <div className="topbar-left">
                <Tool
                  data-action="toggle-nav"
                  label={label}
                  symbol="sidebar"
                  aria-expanded={expanded}
                  aria-controls="library-nav"
                  onClick={toggle}
                />
                <Brand mobile />
              </div>
              <div className="studio-search" role="search">
                <Icon name="search" />
                <input
                  ref={search}
                  id="global-query"
                  type="search"
                  enterKeyHint="search"
                  autoComplete="off"
                  aria-label={t("library.search")}
                  placeholder={t("library.searchHint")}
                  defaultValue={query}
                  onCompositionStart={() => {
                    composingSearch.current = true;
                    clearTimeout(searchTimer.current);
                  }}
                  onCompositionEnd={(e) => {
                    composingSearch.current = false;
                    updateSearch(e.currentTarget.value);
                  }}
                  onChange={(e) => {
                    if (!composingSearch.current)
                      updateSearch(e.currentTarget.value);
                  }}
                />
                <Tool
                  label={t("search.clear")}
                  symbol="close"
                  onClick={() => {
                    clearSearch();
                    search.current?.focus();
                  }}
                />
                <kbd>{mod} K</kbd>
              </div>
              <button
                className="button import-button"
                aria-label={t("library.import")}
                onClick={() => action("import")}
              >
                <Icon name="importBook" />
                <span>{t("library.import")}</span>
              </button>
            </header>
            <main className="studio-main" id="main">
              <Shelf
                data={data}
                query={query}
                clear={clearSearch}
                folder={folder}
                setFolder={setFolder}
                saveFolder={saveFolder}
                removeFolder={async (name) => {
                  try {
                    const undo = await removeFolder(name);
                    if (undo)
                      notify(t("notice.folderDeleted", { name }), async () => {
                        await undo();
                        document
                          .getElementById("collection-filter")
                          ?.focus({ preventScroll: true });
                      });
                  } catch (e) {
                    notify(String(e));
                  }
                }}
                open={open}
                action={action}
              />
            </main>
          </div>
        </div>
      </div>
      <div id="library-layer">
        <Suspense fallback={null}>
          {active && (
            <Reader
              key={active.id}
              book={active}
              prefs={data.prefs}
              close={close}
            />
          )}
          {settings && <Settings data={data} notify={notify} close={close} />}
        </Suspense>
      </div>
      {dialog && (
        <LibraryDialog
          {...dialog}
          data={data}
          folder={folder}
          notify={notify}
          close={() => setDialog(null)}
          saveFolder={saveFolder}
          removeFolder={removeFolder}
          afterImport={(v) => {
            setFolder(v);
            clearSearch();
            void patchPrefs({ sort: "added" });
          }}
        />
      )}
      <div id="toast-root" role="status" aria-live="polite">
        {notice && (
          <div className="toast">
            <span
              className={notice.undo ? "collection-notice" : undefined}
              title={notice.undo ? notice.text : undefined}
            >
              {notice.text}
            </span>
            {notice.undo && (
              <button
                onClick={async () => {
                  await notice.undo?.();
                  setNotice(null);
                }}
              >
                {t("action.undo")}
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
