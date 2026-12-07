import { t, type MessageKey, languageNames, isLocale } from "../i18n";
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Cover,
  Icon,
  Modal,
  Papers,
  Select,
  Tool,
  TypeControls,
  typeStyle,
} from "./controls";
import { isTauri } from "@tauri-apps/api/core";
import {
  fontExtensions,
  importFontFile,
  pickNativeFont,
} from "../storage/readingFont";
import { themeOptions, type Catalog } from "../model";
import { patchPrefs } from "../storage/catalog";
import { files, type LibraryLocation } from "../storage/files";
import { useCustomFontName } from "./useCustomFontName";
import { useSheet } from "./useSheet";
import type { useDesktopUpdate } from "./useDesktopUpdate";
import type { Notify } from "./Toast";
const ReleaseNotes = lazy(() => import("./ReleaseNotes"));
const symbols = {
  appearance: "sun",
  reading: "book",
  language: "language",
  storage: "storage",
  shortcuts: "keyboard",
  about: "info",
};
type Tab = keyof typeof symbols;
function Row({
  name,
  detail,
  children,
}: {
  name: string;
  detail?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="setting-row">
      <div>
        {name}
        {detail && <small>{detail}</small>}
      </div>
      {children}
    </div>
  );
}
function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="pref-group">
      {title && <h3>{title}</h3>}
      <div className="pref-rows">{children}</div>
    </section>
  );
}
export function Settings({
  data,
  close,
  notify,
  update,
  showUpdates,
}: {
  data: Pick<Catalog, "prefs" | "folders"> & { revision: number };
  close: () => void;
  notify: Notify;
  update: ReturnType<typeof useDesktopUpdate>;
  showUpdates: boolean;
}) {
  const [preview, setPreview] = useState<Catalog["books"]>([]);
  useEffect(() => {
    let live = true;
    files
      .query({
        folder: "",
        search: "",
        sort: "recent",
        locale: data.prefs.locale,
        limit: 3,
        offset: 0,
      })
      .then((result) => {
        if (live) setPreview(result.books);
      })
      .catch((error) => {
        if (live) notify(String(error));
      });
    return () => {
      live = false;
    };
  }, [data.revision, data.prefs.locale, notify]);

  const [tab, setTab] = useState<Tab>(showUpdates ? "about" : "appearance"),
    [showLicenses, setShowLicenses] = useState(false),
    [location, setLocation] = useState<LibraryLocation>(),
    [licenses, setLicenses] = useState(""),
    [busy, setBusy] = useState(false);
  const { drawer, dismiss, handle } = useSheet(close);
  const restore = useRef<HTMLInputElement>(null),
    font = useRef<HTMLInputElement>(null);
  const names = {
    appearance: t("settings.appearance"),
    reading: t("settings.typography"),
    language: t("settings.language"),
    storage: t("settings.storage"),
    shortcuts: t("settings.shortcuts"),
    about: t("settings.about"),
  };
  const p = data.prefs,
    mod = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
  const customFontName = useCustomFontName(
    tab === "reading" ? p.customFont : undefined,
  );
  useEffect(() => {
    if (tab === "storage")
      void files
        .location()
        .then(setLocation)
        .catch((error) => notify(String(error)));
  }, [tab, p.locale, notify]);
  useEffect(() => {
    if (!showLicenses || licenses) return;
    let active = true;
    Promise.all(
      [
        "/foliate/LICENSE",
        "/licenses/shadcn-ui.txt",
        "/design/licenses.txt",
        "/licenses/runtime.txt",
        "/licenses/pdf-cover.txt",
      ].map(async (path) => {
        const response = await fetch(path);
        if (!response.ok) throw Error(`${response.status} ${path}`);
        return response.text();
      }),
    )
      .then((parts) => {
        if (active) setLicenses(parts.join("\n\n"));
      })
      .catch((error) => {
        if (active) {
          setShowLicenses(false);
          notify(String(error));
        }
      });
    return () => {
      active = false;
    };
  }, [showLicenses, licenses, notify]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        showLicenses ||
        document.querySelector("[data-radix-popper-content-wrapper]")
      )
        return;
      if (e.key === "Escape") {
        e.preventDefault();
        dismiss();
      }
      if (e.key === "Tab") {
        const all = [
          ...drawer.current!.querySelectorAll<HTMLButtonElement>(
            'button:enabled,input:not([hidden]),[role=slider][tabindex="0"]',
          ),
        ].filter((n) => n.offsetWidth);
        if (e.shiftKey && document.activeElement === all[0]) {
          e.preventDefault();
          all.at(-1)?.focus();
        } else if (!e.shiftKey && document.activeElement === all.at(-1)) {
          e.preventDefault();
          all[0]?.focus();
        }
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [showLicenses, close]);
  function action(label: string, fn: () => void) {
    return (
      <button className="pref-action" disabled={busy} onClick={fn}>
        {label}
      </button>
    );
  }
  async function transfer(job: () => Promise<unknown>, message: MessageKey) {
    setBusy(true);
    try {
      if ((await job()) !== false) notify(t(message));
    } catch (e) {
      notify(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="library-scrim" onClick={dismiss} />
      <section
        className="library-drawer layer-scroll"
        ref={drawer}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t("settings.title")}
      >
        <div className="sheet-grab" aria-hidden="true" {...handle}>
          <i />
        </div>
        <Tool
          className="icon-button drawer-close"
          label={t("panel.close")}
          symbol="close"
          onClick={dismiss}
        />
        <div className="preferences">
          <header className="preferences-title">
            <h1>{t("settings.title")}</h1>
          </header>
          <div className="preferences-grid">
            <nav
              className="preferences-nav"
              aria-label={t("settings.categories")}
            >
              {(Object.keys(names) as Tab[]).map((t, i) => (
                <button
                  key={t}
                  aria-current={tab === t ? "page" : "false"}
                  onClick={() => setTab(t)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                      e.preventDefault();
                      const n = (i + (e.key === "ArrowDown" ? 1 : -1) + 6) % 6;
                      setTab((Object.keys(names) as Tab[])[n]);
                      (
                        e.currentTarget.parentElement!.children[
                          n
                        ] as HTMLElement
                      ).focus();
                    }
                  }}
                >
                  <Icon name={symbols[t]} />
                  {names[t]}
                </button>
              ))}
            </nav>
            <section className="preferences-detail">
              <h2>{names[tab]}</h2>
              <div className="mobile-preference">
                <Select
                  label={t("settings.categories")}
                  value={tab}
                  options={names}
                  change={(v) => setTab(v as Tab)}
                  icon={symbols[tab]}
                />
              </div>
              {tab === "appearance" && (
                <>
                  <div
                    className="appearance-preview"
                    aria-label={t("settings.preview")}
                  >
                    <div className="mini-window">
                      <div className="mini-rail">
                        <Icon name="library" />
                      </div>
                      <div className="mini-library">
                        <strong>{t("library.heading")}</strong>
                        <div className="mini-shelf">
                          {preview.map((b) => (
                            <div key={b.id}>
                              <Cover book={b} />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                  <Papers
                    label={t("settings.theme")}
                    options={themeOptions}
                    value={p.theme}
                    change={(theme) => void patchPrefs({ theme })}
                  />
                </>
              )}
              {tab === "reading" && (
                <>
                  <article className="type-specimen" style={typeStyle(p)}>
                    <small>{t("settings.typePreview")}</small>
                    <p lang="zh-CN">
                      清晨的湖面映着树影。
                      <br />
                      沿着岸边，再读一页。
                    </p>
                    <p lang="en">
                      Morning light on the water.
                      <br />
                      I turn another page.
                    </p>
                  </article>
                  <Group title={t("settings.body")}>
                    <TypeControls
                      prefs={p}
                      customFontName={customFontName}
                      change={patchPrefs}
                    />
                  </Group>
                  <Group>
                    <Row
                      name={customFontName || t("font.custom")}
                      detail={t("font.formats")}
                    >
                      {action(
                        p.customFont ? t("font.replace") : t("font.import"),
                        () => {
                          if (isTauri())
                            void transfer(pickNativeFont, "font.applied");
                          else font.current?.click();
                        },
                      )}
                    </Row>
                  </Group>
                  <input
                    ref={font}
                    type="file"
                    hidden
                    accept={fontExtensions.map((ext) => "." + ext).join(",")}
                    onChange={(e) => {
                      const file = e.currentTarget.files?.[0];
                      e.currentTarget.value = "";
                      if (file)
                        void transfer(
                          () => importFontFile(file),
                          "font.applied",
                        );
                    }}
                  />
                </>
              )}
              {tab === "language" && (
                <Group title={t("settings.displayLanguage")}>
                  <Row name={t("settings.interfaceLanguage")}>
                    <Select
                      label={t("settings.interfaceLanguage")}
                      value={p.locale}
                      options={languageNames}
                      change={(value) => {
                        if (isLocale(value)) void patchPrefs({ locale: value });
                      }}
                    />
                  </Row>
                </Group>
              )}
              {tab === "storage" && (
                <>
                  <Group title={t("settings.device")}>
                    <Row
                      name={t("storage.location")}
                      detail={
                        location && (
                          <span className="library-path">
                            {location.label
                              .match(/[/\\]*[^/\\]+[/\\]*|[/\\]+/g)
                              ?.map((part, index) => (
                                <span key={index}>{part}</span>
                              ))}
                          </span>
                        )
                      }
                    >
                      {location?.open &&
                        action(t("storage.view"), () => {
                          void location
                            .open?.()
                            .catch((error) => notify(String(error)));
                        })}
                    </Row>
                  </Group>
                  <Group title={t("storage.backups")}>
                    <Row
                      name={t("storage.exportLibrary")}
                      detail={t("storage.backupContents")}
                    >
                      {action(
                        t("storage.exportBackup"),
                        () =>
                          void transfer(
                            async () =>
                              (await import("../storage/backup")).backup(),
                            "storage.exported",
                          ),
                      )}
                    </Row>
                    <Row
                      name={t("storage.restore")}
                      detail={t("storage.restoreDetail")}
                    >
                      {action(t("storage.chooseBackup"), () =>
                        restore.current?.click(),
                      )}
                    </Row>
                  </Group>
                  <input
                    type="file"
                    accept=".zip"
                    ref={restore}
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f)
                        void transfer(
                          async () =>
                            (await import("../storage/backup")).restore(f),
                          "storage.restored",
                        );
                      e.target.value = "";
                    }}
                  />
                </>
              )}
              {tab === "shortcuts" && (
                <Group title={t("settings.keyboard")}>
                  {[
                    [t("library.search"), mod + " K"],
                    [t("library.import"), mod + " O"],
                    [t("reader.find"), mod + " F"],
                    [t("reader.turnPage"), "← / →"],
                    [t("panel.close"), "Esc"],
                  ].map(([name, key]) => (
                    <Row key={name} name={name}>
                      <kbd className="key">{key}</kbd>
                    </Row>
                  ))}
                </Group>
              )}
              {tab === "about" && (
                <>
                  <div className="product-signature">
                    <svg viewBox="0 0 40 40" aria-hidden="true">
                      <path d="M5 4 15 10V19L25 13V4L35 10V36L25 30V21L15 27V36L5 30Z" />
                    </svg>
                    <strong>hearthread</strong>
                    <small>
                      {t("settings.version", { version: update.version })}
                    </small>
                  </div>
                  {update.phase !== "off" && (
                    <Group>
                      <div
                        className={
                          update.release ? "update-release" : undefined
                        }
                      >
                        <Row
                          name={
                            update.release
                              ? t("update.available", {
                                  version: update.release.version,
                                })
                              : t("update.title")
                          }
                          detail={
                            <span role="status">
                              {update.phase === "available"
                                ? null
                                : t(`update.${update.phase}`)}
                              {update.phase === "downloading" &&
                                update.progress !== undefined &&
                                ` ${update.progress}%`}
                            </span>
                          }
                        >
                          {update.phase === "checkFailed" &&
                            action(t("update.retry"), update.retryCheck)}
                          {["available", "downloadFailed"].includes(
                            update.phase,
                          ) && action(t("update.download"), update.download)}
                          {["ready", "installFailed", "restartFailed"].includes(
                            update.phase,
                          ) &&
                            action(
                              t(
                                update.phase === "restartFailed"
                                  ? "update.restart"
                                  : "update.install",
                              ),
                              update.install,
                            )}
                        </Row>
                        {update.release?.body?.trim() && (
                          <div className="update-notes">
                            <Suspense fallback={<p>{update.release.body}</p>}>
                              <ReleaseNotes>{update.release.body}</ReleaseNotes>
                            </Suspense>
                          </div>
                        )}
                      </div>
                    </Group>
                  )}
                  <Group>
                    <Row name={t("settings.credits")}>
                      {action(t("settings.viewLicenses"), () =>
                        setShowLicenses(true),
                      )}
                    </Row>
                  </Group>
                </>
              )}
            </section>
          </div>
        </div>
      </section>
      {showLicenses && (
        <Modal
          className="license-dialog"
          title={t("settings.licenses")}
          close={() => setShowLicenses(false)}
        >
          {licenses ? (
            <pre>{licenses}</pre>
          ) : (
            <span role="status">{t("settings.loadingLicenses")}</span>
          )}
        </Modal>
      )}
    </>
  );
}
