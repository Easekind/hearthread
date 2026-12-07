import { useEffect, useRef, useState } from "react";
import { BundleType, getBundleType, getVersion } from "@tauri-apps/api/app";
import { isTauri } from "@tauri-apps/api/core";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { withCatalog } from "../storage/catalog";
import { version as buildVersion } from "../../package.json";

type Phase =
  | "off"
  | "checking"
  | "current"
  | "checkFailed"
  | "available"
  | "downloading"
  | "downloadFailed"
  | "ready"
  | "installing"
  | "installFailed"
  | "restartFailed";

export function useDesktopUpdate() {
  const [version, setVersion] = useState(buildVersion);
  const [phase, setPhase] = useState<Phase>("off");
  const [progress, setProgress] = useState<number>();
  const [dismissed, setDismissed] = useState(false);
  const [release, setRelease] = useState<Update | null>(null);
  const [attempt, setAttempt] = useState(0);
  const busy = useRef(false);

  useEffect(() => {
    if (!isTauri()) return;
    let live = true;
    let found: Update | null = null;
    void getVersion()
      .then((v) => {
        if (live) setVersion(v);
      })
      .catch(() => {});
    async function checkRelease() {
      try {
        const bundle = await getBundleType();
        if (!live || (bundle !== BundleType.App && bundle !== BundleType.Nsis))
          return;
        setPhase("checking");
        found = await check({ timeout: 12000 });
        if (!live) {
          await found?.close();
          return;
        }
        setRelease(found);
        setPhase(found ? "available" : "current");
      } catch {
        if (live) setPhase("checkFailed");
      }
    }
    void checkRelease();
    return () => {
      live = false;
      void found?.close().catch(() => {});
    };
  }, [attempt]);

  async function download() {
    if (!release || busy.current) return;
    busy.current = true;
    setPhase("downloading");
    setProgress(undefined);
    let total = 0,
      received = 0;
    try {
      await release.download((event) => {
        if (event.event === "Started") total = event.data.contentLength ?? 0;
        if (event.event === "Progress" && total > 0) {
          received += event.data.chunkLength;
          setProgress(Math.min(100, Math.floor((100 * received) / total)));
        }
      });
      setPhase("ready");
    } catch {
      setPhase("downloadFailed");
    } finally {
      busy.current = false;
    }
  }

  async function install() {
    if (!release || busy.current) return;
    busy.current = true;
    setPhase("installing");
    let installed = phase === "restartFailed";
    try {
      // The reader saves before returning to the library. Finish queued library
      // writes before Windows starts its installer and exits this process.
      await withCatalog(async () => {
        if (!installed) await release.install();
        installed = true;
        await relaunch();
      });
    } catch {
      setPhase(installed ? "restartFailed" : "installFailed");
    } finally {
      busy.current = false;
    }
  }

  return {
    version,
    phase,
    progress,
    release,
    dismissed,
    dismiss: () => setDismissed(true),
    retryCheck: () => setAttempt((value) => value + 1),
    download,
    install,
  };
}
