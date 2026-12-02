import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { t } from "../i18n";
import { Icon, Tool } from "../ui/controls";

interface Props {
  id: string;
  label: string;
  names: string[];
  value: string;
  change: (name: string) => void;
  save: (previous: string, name: string) => Promise<void>;
  remove?: (name: string) => Promise<void>;
  disabled?: boolean;
}

function NameField({
  previous,
  names,
  save,
  cancel,
}: {
  previous: string;
  names: string[];
  save: (name: string) => Promise<void>;
  cancel: () => void;
}) {
  const [draft, setDraft] = useState(previous);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  const name = draft.trim();
  const error =
    name !== previous && names.includes(name)
      ? t("error.folderExists")
      : failure;
  return (
    <form
      className="collection-editor"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        if (e.key === "Escape") {
          e.preventDefault();
          if (!busy) cancel();
        }
        if (e.key === "Tab") {
          const controls = Array.from(
            e.currentTarget.querySelectorAll<HTMLElement>(
              "input,button:enabled",
            ),
          );
          const index = controls.indexOf(document.activeElement as HTMLElement);
          e.preventDefault();
          controls[
            (index + controls.length + (e.shiftKey ? -1 : 1)) % controls.length
          ]?.focus();
        }
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name || error || busy) return;
        setBusy(true);
        try {
          await save(name);
        } catch (e) {
          setFailure(e instanceof Error ? e.message : String(e));
          setBusy(false);
        }
      }}
    >
      <div className="collection-edit-row">
        <input
          ref={input}
          aria-label={t("dialog.collectionName")}
          placeholder={t("dialog.collectionName")}
          maxLength={80}
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="done"
          value={draft}
          readOnly={busy}
          aria-invalid={!!error}
          aria-describedby={error ? "collection-feedback" : undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            setFailure("");
          }}
        />
        <Tool
          type="submit"
          symbol="check"
          label={t("action.save")}
          className="menu-row-action"
          disabled={!name || !!error || busy}
        />
        <Tool
          symbol="close"
          label={t("action.cancel")}
          className="menu-row-action"
          disabled={busy}
          onClick={cancel}
        />
      </div>
      {error && (
        <small id="collection-feedback" role="status">
          {error}
        </small>
      )}
    </form>
  );
}

function CollectionActions({
  name,
  open,
  setOpen,
  rename,
  remove,
}: {
  name: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  rename: () => void;
  remove?: () => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <Dropdown.Root modal={false} open={open} onOpenChange={setOpen}>
      <Dropdown.Trigger asChild ref={trigger}>
        <button
          type="button"
          role="menuitem"
          className="menu-row-action collection-more"
          aria-label={t("collection.more", { name })}
        >
          <Icon name="more" />
        </button>
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          className="menu library-popup collection-actions"
          aria-label={t("collection.more", { name })}
          align="end"
          sideOffset={6}
          collisionPadding={8}
          loop
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              setOpen(false);
            }
          }}
          onCloseAutoFocus={(e) => {
            if (!trigger.current?.isConnected) e.preventDefault();
          }}
        >
          <Dropdown.Item asChild onSelect={rename}>
            <button type="button">
              <Icon name="edit" />
              {t("action.rename")}
            </button>
          </Dropdown.Item>
          {remove && (
            <Dropdown.Item asChild onSelect={remove}>
              <button type="button" className="destructive">
                <Icon name="trash" />
                {t("action.delete")}
              </button>
            </Dropdown.Item>
          )}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

export function CollectionPicker({
  id,
  label,
  names,
  value,
  change,
  save,
  remove,
  disabled,
}: Props) {
  const [open, setOpen] = useState(false);
  const [actions, setActions] = useState<string | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const focusAfterEdit = useRef<string | null>(null);
  const labelFor = (name: string) => name || t("library.allCollections");
  function finish(name: string) {
    focusAfterEdit.current = name;
    setEdit(null);
  }
  useLayoutEffect(() => {
    if (edit !== null || focusAfterEdit.current === null) return;
    const name = focusAfterEdit.current;
    focusAfterEdit.current = null;
    const target = name
      ? Array.from(
          content.current?.querySelectorAll<HTMLButtonElement>(
            "[data-option]",
          ) ?? [],
        ).find((b) => b.dataset.option === name)
      : content.current?.querySelector<HTMLButtonElement>("[data-new-folder]");
    target?.focus({ preventScroll: true });
  }, [edit]);
  const field = edit !== null && (
    <NameField
      key={edit}
      previous={edit}
      names={names}
      cancel={() => finish(edit)}
      save={async (name) => {
        await save(edit, name);
        if (!edit || value === edit) change(name);
        finish(name);
      }}
    />
  );
  // Radix focuses an item on pointer move and its parent menu on pointer leave.
  // Keep focus inside the open actions menu or inline editor while crossing rows.
  function keepCollectionFocus(event: PointerEvent) {
    if (event.pointerType === "mouse" && (actions !== null || edit !== null))
      event.preventDefault();
  }
  function option(name: string) {
    return (
      <Dropdown.Item
        asChild
        textValue={labelFor(name)}
        onPointerMove={keepCollectionFocus}
        onPointerLeave={keepCollectionFocus}
        onKeyDown={(e) => {
          if (name && e.key === "ArrowRight") {
            e.preventDefault();
            setActions(name);
          }
        }}
        onSelect={(e) => {
          if (
            name &&
            name !== value &&
            matchMedia("(hover:none), (pointer:coarse)").matches
          )
            e.preventDefault();
          setEdit(null);
          setActions(null);
          change(name);
        }}
      >
        <button
          type="button"
          role="menuitemradio"
          aria-checked={value === name}
          data-option={name}
          title={labelFor(name)}
        >
          <span>{labelFor(name)}</span>
          {name === value && <Icon name="check" />}
        </button>
      </Dropdown.Item>
    );
  }
  return (
    <Dropdown.Root
      modal={false}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setEdit(null);
          setActions(null);
        }
      }}
    >
      <Dropdown.Trigger asChild>
        <button
          type="button"
          id={id}
          className="tool-trigger field-trigger"
          disabled={disabled}
          aria-label={t("select.value", { label, value: labelFor(value) })}
          title={labelFor(value)}
        >
          {id === "collection-filter" && <Icon name="folder" />}
          <span>{labelFor(value)}</span>
          <Icon name="down" />
        </button>
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          ref={content}
          className="menu library-popup"
          aria-label={label}
          align="end"
          sideOffset={6}
          collisionPadding={8}
          loop
          onFocus={(e) => {
            if (e.target !== e.currentTarget) return;
            content.current
              ?.querySelector<HTMLElement>("[aria-checked=true]")
              ?.focus();
          }}
          onEscapeKeyDown={(e) => {
            if (edit !== null) {
              e.preventDefault();
              finish(edit);
            }
          }}
        >
          <div className="collection-options">
            {option("")}
            {names.map((name) => (
              <div key={name} className="collection-entry">
                {edit === name ? (
                  field
                ) : (
                  <div className="collection-row">
                    {option(name)}
                    <CollectionActions
                      name={name}
                      open={actions === name}
                      setOpen={(next) => {
                        if (next) setEdit(null);
                        setActions((current) =>
                          next ? name : current === name ? null : current,
                        );
                      }}
                      rename={() => setEdit(name)}
                      remove={
                        remove &&
                        (() => {
                          setOpen(false);
                          setActions(null);
                          void remove(name);
                        })
                      }
                    />
                  </div>
                )}
              </div>
            ))}
            <hr />
            <div className="collection-footer">
              {edit === "" ? (
                field
              ) : (
                <Dropdown.Item
                  asChild
                  onPointerMove={keepCollectionFocus}
                  onPointerLeave={keepCollectionFocus}
                  onSelect={(e) => {
                    e.preventDefault();
                    setActions(null);
                    setEdit("");
                  }}
                >
                  <button type="button" data-new-folder>
                    <Icon name="plus" />
                    {t("dialog.folder")}
                  </button>
                </Dropdown.Item>
              )}
            </div>
          </div>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
