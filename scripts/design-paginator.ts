// The standalone interaction study uses the application's reader gestures.
import "../public/foliate/paginator.js";
import { pageTurns } from "../src/reader/pageTurns";
import { bindSwipe } from "../src/reader/swipe";
import type { EpubView } from "../src/reader/foliate";

function bind(renderer: EpubView["renderer"], signal: AbortSignal) {
  const view = { renderer };
  const turns = pageTurns(view, signal, console.error);
  renderer.setAttribute("no-swipe", "");
  bindSwipe(renderer, view, turns, signal);
  renderer.addEventListener(
    "load",
    (event) => {
      const doc: Document = (event as CustomEvent).detail.doc;
      bindSwipe(doc.documentElement, view, turns);
    },
    { signal },
  );
  return turns;
}

Object.assign(window, { EditionPagination: { bind } });
