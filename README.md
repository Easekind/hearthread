# Hearthread

English · [简体中文](README.zh-CN.md)

Hearthread is a local-first personal library for macOS, Windows, iOS and Android. You can read books and documents offline. Image management is planned.

![English book covers on the library shelf](docs/images/library.png)

![Walden in a two-page spread with the reading toolbar visible](docs/images/reader.png)

## Features

- **One personal library.** Organize EPUB books, PDFs and Markdown documents by category and search them from one shelf. Image management is planned.
- **Immersive reading.** Tap the page to hide the controls, adjust the font and line spacing, and return to the passage where you left off. Reading starts in single-page mode. On wider tablet and desktop windows, you can switch to a two-page spread.
- **Desktop and mobile.** hearthread targets macOS, Windows, iOS and Android. A library backup lets you carry your books and reading positions to another device.
- **Efficient rendering.** Markdown and reflowable EPUB share text pagination. PDFs use the same single-page and spread layout as fixed-layout EPUB, with PDF.js drawing each original page and its selectable text.

## Local development

Install Bun 1.3.10, Node.js 22.23 or later, stable Rust and the tools listed in the [Tauri platform prerequisites](https://v2.tauri.app/start/prerequisites/).

Run these commands from the repository root to start the desktop app.

```sh
bun install --frozen-lockfile
bun run tauri dev
```

For platform build commands, see the [build workflow](.github/workflows/platforms.yml).
