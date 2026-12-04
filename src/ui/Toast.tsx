import { useEffect, useRef } from "react";
import { t } from "../i18n";
export type Notify = (
  message: string,
  undo?: () => void | Promise<void>,
  deadline?: number,
) => void;

export type Notice = {
  text: string;
  deadline?: number;
  undo?: () => void | Promise<void>;
};

export function Toast({
  notice,
  dismiss,
  notify,
}: {
  notice: Notice | null;
  dismiss: () => void;
  notify: Notify;
}) {
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!notice) return;
    if (notice.deadline !== undefined) {
      const timer = setTimeout(
        dismiss,
        Math.max(0, notice.deadline - Date.now()),
      );
      return () => clearTimeout(timer);
    }
    let timer: ReturnType<typeof setTimeout>;
    let remaining = notice.undo ? 8000 : 4500,
      start = 0;
    const node = element.current!;
    const stop = () => {
      clearTimeout(timer);
      if (start) remaining -= performance.now() - start;
      start = 0;
    };
    const resume = () => {
      stop();
      if (document.hidden || node.matches(":focus-within,:hover")) return;
      start = performance.now();
      timer = setTimeout(dismiss, remaining);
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
  }, [notice, dismiss]);
  return (
    <div id="toast-root" role="status" aria-live="polite">
      {notice && (
        <div className="toast" ref={element}>
          <span
            className={notice.undo ? "collection-notice" : undefined}
            title={notice.undo ? notice.text : undefined}
          >
            {notice.text}
          </span>
          {notice.undo && (
            <button
              onClick={async () => {
                dismiss();
                try {
                  await notice.undo?.();
                } catch (error) {
                  notify(String(error));
                }
              }}
            >
              {t("action.undo")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
