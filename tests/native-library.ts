import { test as base } from "@playwright/test";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import type { Page } from "@playwright/test";

export { expect, type Page, type Locator } from "@playwright/test";

// Chrome drives layout and reader gestures. All catalog and object requests go
// to the Rust store in a separate, disposable directory for each library.
export async function attachLibrary(page: Page) {
  const root = await mkdtemp(path.join(tmpdir(), "hearthread-e2e-"));
  const child = spawn(
    path.resolve(
      "src-tauri/target/debug/examples/storage_driver" +
        (process.platform === "win32" ? ".exe" : ""),
    ),
    [root],
    { stdio: ["pipe", "pipe", "inherit"] },
  );
  const closed = new Promise<void>((resolve) =>
    child.once("close", () => resolve()),
  );
  const lines = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();
  let queue = Promise.resolve();
  await page.route("**/__test_library__/**", async (route) => {
    const request = route.request();
    const command = new URL(request.url()).pathname.split("/").pop()!;
    if (request.method() === "GET" && /^[a-f0-9]{64}$/.test(command)) {
      await route.fulfill({
        body: await readFile(path.join(root, "objects", command)),
        contentType: "application/octet-stream",
      });
      return;
    }
    if (request.method() === "GET" && /^[a-f0-9]{64}\.webp$/.test(command)) {
      const bytes = await readFile(
        path.join(root, "cache", "covers", command),
      ).catch(() => null);
      await route.fulfill(
        bytes ? { body: bytes, contentType: "image/webp" } : { status: 404 },
      );
      return;
    }
    const binary =
      request.headers()["content-type"] === "application/octet-stream";
    const job = queue.then(async () => {
      const input = binary ? randomUUID() : undefined;
      try {
        if (input)
          await writeFile(path.join(root, input), request.postDataBuffer()!);
        const args = binary
          ? {
              digest: request.headers()["x-digest"],
              width: Number(request.headers()["x-width"]),
              height: Number(request.headers()["x-height"]),
              id: Number(request.headers()["x-upload"]),
              offset: Number(request.headers()["x-offset"]),
            }
          : request.postDataJSON();
        child.stdin.write(JSON.stringify({ cmd: command, args, input }) + "\n");
        const line = await lines.next();
        if (line.done) throw Error("Native test library exited");
        await route.fulfill({
          body: line.value,
          contentType: "application/json",
        });
      } finally {
        if (input) await rm(path.join(root, input), { force: true });
      }
    });
    queue = job.catch(() => {});
    await job;
  });
  await page.addInitScript(() => {
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        convertFileSrc: (name: string) =>
          location.origin + "/__test_library__/" + name.split(/[\\/]/).pop(),
        async invoke(
          command: string,
          args: Record<string, unknown> | ArrayBuffer | Uint8Array = {},
          options?: { headers: Record<string, string> },
        ) {
          // Simulate the OS save picker with a Playwright-capturable download.
          if (command === "plugin:dialog|save")
            return (args as { options: { defaultPath: string } }).options
              .defaultPath;
          if (command === "plugin:fs|write_file") {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([args as ArrayBuffer]));
            a.download = decodeURIComponent(options!.headers.path);
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 2000);
            return;
          }
          const binary =
            args instanceof ArrayBuffer || ArrayBuffer.isView(args);
          const response = await fetch("/__test_library__/" + command, {
            method: "POST",
            headers: {
              ...options?.headers,
              "content-type": binary
                ? "application/octet-stream"
                : "application/json",
            },
            body: binary ? (args as ArrayBuffer) : JSON.stringify(args),
          });
          const result = await response.json();
          if (result.error) throw result.error;
          return ["catalog_snapshot", "cover_bytes"].includes(command)
            ? Uint8Array.from(result.value).buffer
            : result.value;
        },
      },
    });
  });
  return async () => {
    // Reading progress may still be debounced when the scenario ends. Stop
    // accepting requests and drain their handlers before closing the driver.
    if (!page.isClosed()) await page.unrouteAll({ behavior: "wait" });
    await queue;
    child.stdin.end();
    await closed;
    await rm(root, { recursive: true, force: true });
  };
}

export const test = base.extend({
  page: async ({ page }, use) => {
    const close = await attachLibrary(page);
    try {
      await use(page);
    } finally {
      await close();
    }
  },
});
