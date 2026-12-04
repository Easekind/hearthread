import type { PageTurns } from "./pageTurns";
import type { EpubView } from "./foliate";

// Contacts within this radius are taps, including minor movement while lifting.
const tapSlop = 6;

export function bindSwipe(
  surface: HTMLElement,
  view: Pick<EpubView, "renderer">,
  turns: PageTurns,
  signal?: AbortSignal,
) {
  let start: Touch | undefined;
  let drag: ReturnType<PageTurns["drag"]>;
  let initialDirection = 0;
  let extent = 1;
  function reset() {
    drag?.end(false);
    drag = undefined;
    start = undefined;
    initialDirection = 0;
  }
  const selection = () => surface.ownerDocument.getSelection();
  function direction(touch: Touch) {
    if (!view.renderer || !start || touch.identifier !== start.identifier)
      return 0;
    const dx = start.screenX - touch.screenX;
    const dy = start.screenY - touch.screenY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < tapSlop) return 0;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    return horizontal ? (view.renderer.rtl ? -dx : dx) : dy;
  }
  surface.addEventListener(
    "touchstart",
    (e) => {
      reset();
      start =
        e.touches.length === 1 &&
        selection()?.isCollapsed &&
        (window.visualViewport?.scale ?? 1) <= 1
          ? e.touches[0]
          : undefined;
    },
    { passive: true, signal },
  );
  surface.addEventListener(
    "touchmove",
    (e) => {
      if (!start) return;
      const touch = e.touches[0];
      if (e.touches.length !== 1 || !selection()?.isCollapsed) {
        reset();
        return;
      }
      if (!direction(touch) && !initialDirection) return;
      const dx = start.screenX - touch.screenX;
      const dy = start.screenY - touch.screenY;
      const renderer = view.renderer;
      if (!renderer) return;
      // Let a zoomed page pan natively until a fresh swipe starts at its edge.
      if (
        Math.abs(dy) > Math.abs(dx) &&
        renderer.hasAttribute("overflowing-y") &&
        (dy < 0
          ? renderer.scrollTop > 1
          : renderer.scrollTop + renderer.clientHeight <
            renderer.scrollHeight - 1)
      ) {
        reset();
        return;
      }
      if (e.cancelable) e.preventDefault();
      if (!initialDirection) {
        initialDirection = Math.sign(direction(touch));
        extent = Math.max(
          1,
          Math.abs(dx) >= Math.abs(dy)
            ? renderer.clientWidth
            : renderer.clientHeight,
        );
        drag = turns.drag(initialDirection);
      }
      drag?.move((direction(touch) * initialDirection) / extent);
    },
    { passive: false, signal },
  );
  surface.addEventListener(
    "touchend",
    (e) => {
      const step =
        start && e.touches.length === 0 && selection()?.isCollapsed
          ? direction(e.changedTouches[0])
          : 0;
      const dir = Math.sign(step);
      if (dir || initialDirection) {
        if (e.cancelable) e.preventDefault();
        const commit = !!dir && (!initialDirection || dir === initialDirection);
        if (drag) drag.end(commit);
        else if (commit) turns.step(dir);
      }
      drag = undefined;
      reset();
    },
    { passive: false, signal },
  );
  surface.addEventListener("touchcancel", reset, { passive: true, signal });
}
