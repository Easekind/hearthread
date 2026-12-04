// One turn owns the renderer from the first drag sample through relocation.
// Later discrete inputs keep their order but skip the settling animation.
import type { EpubView } from "./foliate";

export function pageTurns(
  view: Pick<EpubView, "renderer">,
  signal: AbortSignal,
  fail: (error: unknown) => void,
  onCommit?: () => void,
) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const queue: number[] = [];
  type Turn = {
    direction: number;
    prepared: Promise<boolean>;
    progress: number;
    released: boolean;
    reversing: boolean;
    canReverse: boolean;
    ready: boolean;
    fast: boolean;
  };
  let active: Turn | undefined;

  signal.addEventListener("abort", cancel, { once: true });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden && active?.released) view.renderer.finishPageTurn();
    },
    { signal },
  );
  function begin(direction: number) {
    const turn: Turn = {
      direction,
      canReverse: direction > 0 ? !view.renderer.atEnd : !view.renderer.atStart,
      reversing: false,
      ready: false,
      prepared: Promise.resolve(view.renderer.beginPageTurn(direction > 0)),
      progress: 0,
      released: false,
      fast: false,
    };
    active = turn;
    // Preparation may fail while a finger is still down.
    void turn.prepared.then(
      (ready) => {
        turn.ready = ready;
      },
      (error) => {
        if (active === turn) {
          cancel();
          fail(error);
        }
      },
    );
    return turn;
  }
  async function settle(turn: Turn, commit: boolean) {
    turn.released = true;
    turn.canReverse &&= commit;
    if (!commit && !turn.ready) {
      cancel();
      return;
    }
    try {
      const ready = await turn.prepared;
      if (turn !== active) return;
      if (ready) {
        const remaining = commit ? 1 - turn.progress : turn.progress;
        const duration =
          document.hidden || reduced.matches || turn.fast || queue.length
            ? 0
            : 160 * remaining;
        if (commit) onCommit?.();
        await view.renderer.endPageTurn(commit, duration);
      }
    } catch (error) {
      if (turn === active) fail(error);
    } finally {
      if (turn === active) {
        active = undefined;
        const next = queue.shift();
        if (next !== undefined) step(next);
      }
    }
  }
  function step(direction: number) {
    if (active) {
      if (
        active.released &&
        active.canReverse &&
        !active.reversing &&
        !queue.length &&
        direction === -active.direction
      ) {
        active.reversing = true;
        if (active.ready) view.renderer.finishPageTurn(true);
        else cancel();
        return;
      }
      queue.push(direction);
      active.fast = true;
      view.renderer.finishPageTurn();
    } else void settle(begin(direction), true);
  }
  function cancel() {
    active = undefined;
    queue.length = 0;
    view.renderer?.cancelPageTurn();
  }
  return {
    step,
    cancel,
    drag(direction: number) {
      if (active || reduced.matches) return;
      const turn = begin(direction);
      return {
        move(progress: number) {
          if (active !== turn || turn.released) return;
          turn.progress = Math.min(1, Math.max(0, progress));
          view.renderer.movePageTurn(turn.progress);
        },
        end(commit: boolean) {
          if (active === turn && !turn.released) void settle(turn, commit);
        },
      };
    },
  };
}
export type PageTurns = ReturnType<typeof pageTurns>;
