import { t, type MessageKey } from "../i18n";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
  type ComponentProps,
} from "react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  systemFontOptions,
  readingFontFamily,
  typeLimits,
} from "../reader/typography";
import { Slider } from "./slider";
export { Button } from "./button";
import icons from "./icons.json";
import { files } from "../storage/files";
import { pdfCoverUrl } from "../storage/pdfCover";
import wordmark from "./wordmark.svg?raw";
import jackets from "../library/jackets.json";
import type { Book, Preferences, Theme } from "../model";
export function Icon({ name }: { name: string }) {
  return (
    <svg
      className="ui-glyph"
      data-symbol={name}
      focusable="false"
      aria-hidden="true"
      viewBox="0 0 24 24"
    >
      {name === "sidebar" && (
        <path
          className="sidebar-pane"
          d="M5 4h4v16H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"
          stroke="none"
        />
      )}
      <path d={icons[name as keyof typeof icons]} />
    </svg>
  );
}
export function Brand({ mobile = false }: { mobile?: boolean }) {
  return (
    <>
      <svg
        className={mobile ? "mobile-brand brand-symbol" : "brand-symbol"}
        viewBox="0 0 40 40"
        aria-hidden="true"
      >
        <path d="M5 4 15 10V19L25 13V4L35 10V36L25 30V21L15 27V36L5 30Z" />
      </svg>
      {!mobile && (
        <span
          className="brand-name"
          dangerouslySetInnerHTML={{ __html: wordmark }}
        />
      )}
    </>
  );
}
async function objectUrl(key: string, coverType?: string) {
  if (coverType === "application/pdf") {
    return { url: await pdfCoverUrl(key), release() {} };
  }
  if (!coverType) return files.url(key);
  const bytes = await files.coverBytes(key);
  const url = URL.createObjectURL(new Blob([bytes], { type: coverType }));
  return { url, release: () => URL.revokeObjectURL(url) };
}

export function useObjectUrl(key?: string, coverType?: string) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    setUrl("");
    if (!key) return;
    let active = true,
      release: (() => void) | undefined;
    objectUrl(key, coverType)
      .then((s) => {
        if (active) {
          release = s.release;
          setUrl(s.url);
        } else s.release();
      })
      .catch(() => {});
    return () => {
      active = false;
      release?.();
    };
  }, [key, coverType]);
  return url;
}
export function Cover({ book }: { book: Book }) {
  const image = useObjectUrl(
    book.type === "PDF" ? book.object : book.cover && book.id,
    book.type === "PDF" ? "application/pdf" : book.cover?.mediaType,
  );
  if (book.type === "MD" && book.object) {
    return (
      <div className="book-cover markdown-cover" aria-hidden="true">
        <div className="markdown-jacket">
          <span className="markdown-jacket-title" dir="auto">
            {book.title}
          </span>
        </div>
        <span className="jacket-binding" />
      </div>
    );
  }
  const svg = Object.hasOwn(jackets, book.style)
    ? jackets[book.style as keyof typeof jackets]
    : null;
  return (
    <div className={"book-cover cover-" + book.style} aria-hidden="true">
      {image ? (
        <img className="import-cover" src={image} alt="" />
      ) : svg ? (
        <svg
          className="jacket-face"
          viewBox="0 0 256 358"
          focusable="false"
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <svg className="jacket-face" viewBox="0 0 256 358">
          <text x="24" y="62" className="jacket-sans" fontSize="16">
            {book.type}
          </text>
          <text x="24" y="171" className="jacket-serif" fontSize="20">
            {Array.from(book.title).slice(0, 10).join("")}
          </text>
          <path d="M24 317h208" stroke="currentColor" opacity=".35" />
        </svg>
      )}
      <span className="jacket-binding" />
    </div>
  );
}
export function Tool({
  symbol,
  label,
  className = "icon-button",
  ...props
}: ComponentProps<"button"> & { symbol: string; label: string }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={className}
      {...props}
    >
      {symbol === "type" ? (
        <span className="type-symbol">Aa</span>
      ) : (
        <Icon name={symbol} />
      )}
    </button>
  );
}
export interface Option {
  value?: string;
  label: string;
  run: () => void;
  icon?: string;
  checked?: boolean;
  danger?: boolean;
  divider?: boolean;
}
export function Menu({
  label,
  trigger,
  options,
}: {
  label: string;
  trigger: ReactNode;
  options: Option[];
}) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  return (
    <Dropdown.Root
      modal={false}
      onOpenChange={(open) => {
        if (open)
          setContainer(
            anchor.current?.closest<HTMLElement>(".reading-room") ?? null,
          );
      }}
    >
      <Dropdown.Trigger ref={anchor} asChild>
        {trigger}
      </Dropdown.Trigger>
      <Dropdown.Portal container={container}>
        <Dropdown.Content
          className="menu library-popup"
          aria-label={label}
          align="end"
          sideOffset={6}
          collisionPadding={8}
          loop
        >
          {options.map((o) => (
            <div
              key={
                o.value === undefined
                  ? "action:" + o.label
                  : "option:" + o.value
              }
            >
              {o.divider && <hr />}
              <Dropdown.Item asChild onSelect={o.run}>
                <button
                  type="button"
                  className={o.danger ? "destructive" : ""}
                  role={o.checked === undefined ? "menuitem" : "menuitemradio"}
                  aria-checked={o.checked}
                >
                  {o.icon && <Icon name={o.icon} />}
                  <span>{o.label}</span>
                  {o.checked && <Icon name="check" />}
                </button>
              </Dropdown.Item>
            </div>
          ))}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
export function Select({
  label,
  value,
  options,
  change,
  icon,
  id,
  disabled,
}: {
  label: string;
  value: string;
  options: Record<string, string>;
  change: (key: string) => void;
  icon?: string;
  id?: string;
  disabled?: boolean;
}) {
  return (
    <Menu
      label={label}
      trigger={
        <button
          type="button"
          className="tool-trigger field-trigger"
          aria-label={t("select.value", { label, value: options[value] })}
          id={id}
          disabled={disabled}
        >
          {icon && <Icon name={icon} />}
          <span>{options[value]}</span>
          <Icon name="down" />
        </button>
      }
      options={Object.entries(options).map(([key, title]) => ({
        label: title,
        value: key,
        checked: key === value,
        run: () => change(key),
      }))}
    />
  );
}
export function Modal({
  toast,
  title,
  children,
  footer,
  className = "",
  close,
}: {
  title: string;
  children: ReactNode;
  toast?: ReactNode;
  footer?: ReactNode;
  className?: string;
  close: () => void;
}) {
  const panel = (
    <div className={`modal library-dialog app-modal ${className}`}>
      <div className="row between">
        <DialogPrimitive.Title>{title}</DialogPrimitive.Title>
        <Tool symbol="close" label={t("dialog.close")} onClick={close} />
      </div>
      <div className="dialog-content">{children}</div>
      {footer && <div className="modal-actions">{footer}</div>}
    </div>
  );
  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(opened) => {
        if (!opened) close();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="modal-backdrop" />
        <DialogPrimitive.Content asChild aria-describedby={undefined}>
          {toast ? (
            <div style={{ display: "contents" }}>
              {panel}
              {toast}
            </div>
          ) : (
            panel
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
const themeLabels: Record<Theme, MessageKey> = {
  light: "theme.light",
  paper: "theme.paper",
  dark: "theme.dark",
  system: "theme.system",
};
export function Papers<T extends Theme>({
  value,
  options,
  label,
  change,
}: {
  value: T;
  options: readonly T[];
  label: string;
  change: (p: T) => void;
}) {
  return (
    <div className="paper-choices" role="group" aria-label={label}>
      {options.map((p) => (
        <button
          type="button"
          className="paper-choice"
          aria-pressed={value === p}
          key={p}
          onClick={() => change(p)}
        >
          <span className={"paper-sample " + p} aria-hidden="true">
            {p === "system" ? <Icon name="monitor" /> : "Aa"}
          </span>
          <span>{t(themeLabels[p])}</span>
          {value === p && <Icon name="check" />}
        </button>
      ))}
    </div>
  );
}
export function TypeControls({
  prefs,
  customFontName,
  change,
}: {
  prefs: Preferences;
  customFontName: string;
  change: (p: Partial<Preferences>) => void;
}) {
  const key = prefs.customFont;
  const fonts = useMemo(
    () => ({
      default: t("font.default"),
      ...systemFontOptions(prefs.fontCategory, prefs.locale),
      ...(key
        ? {
            custom: customFontName
              ? t("font.imported", { name: customFontName })
              : t("font.custom"),
          }
        : {}),
    }),
    [prefs.fontCategory, prefs.locale, key, customFontName],
  );
  return (
    <div className="type-controls">
      <div className="face-row">
        <span>{t("font.category")}</span>
        <Select
          label={t("font.category")}
          options={{ serif: t("font.serif"), sans: t("font.sans") }}
          value={prefs.fontCategory}
          change={(category) => {
            if (
              (category === "serif" || category === "sans") &&
              category !== prefs.fontCategory
            )
              change({ fontCategory: category, fontFamily: "default" });
          }}
        />
      </div>
      <div className="face-row">
        <span>{t("font.family")}</span>
        <Select
          label={t("font.family")}
          options={fonts}
          value={
            Object.hasOwn(fonts, prefs.fontFamily)
              ? prefs.fontFamily
              : "default"
          }
          change={(fontFamily) => change({ fontFamily })}
        />
      </div>
      {(
        [
          {
            key: "size",
            label: t("font.size"),
            unit: " px",
            ...typeLimits.size,
            step: 1,
          },
          {
            key: "leading",
            label: t("font.leading"),
            unit: t("font.multiplier"),
            ...typeLimits.leading,
            step: 0.05,
          },
        ] as const
      ).map((v) => (
        <div className="type-slider" key={v.key}>
          {v.label}
          <output>{prefs[v.key] + v.unit}</output>
          <Slider
            aria-label={v.label}
            value={[prefs[v.key]]}
            {...{ min: v.min, max: v.max, step: v.step }}
            onValueChange={([n]) => change({ [v.key]: n })}
          />
        </div>
      ))}
    </div>
  );
}
export const typeStyle = (prefs: Preferences) =>
  ({
    "--reader-size": prefs.size + "px",
    "--reader-leading": prefs.leading,
    "--reading-face": readingFontFamily(prefs),
  }) as CSSProperties;
