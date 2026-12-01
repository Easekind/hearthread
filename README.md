# hearthread

English · [简体中文](README.zh-CN.md)

Hearthread is a local-first, cross-platform personal library. It starts with immersive reading and is growing to unify books, documents and images in one place.

The starter library includes eight chapter selections from _Walden_ (EPUB), an 80-page illustrated selection from _The Seven Lamps of Architecture_ (PDF), and all twenty books of _The Analects_ (Markdown). All three open offline and can be exported.

![The book wall with three covers and the selected book in the reading bar](docs/verification/library-desktop.png)

![A sample chapter in reading view with the controls tucked away](docs/verification/reader-desktop.png)

## Features

- **One personal library.** Organize EPUB books, PDFs and Markdown documents by category and search them from one shelf. Image management is planned.
- **Immersive reading.** Tap the page to hide the controls, adjust the font and line spacing, and return to the passage where you left off. Reading starts in single-page mode. On wider tablet and desktop windows, you can switch to a two-page spread.
- **Desktop and mobile.** hearthread targets macOS, Windows, iOS and Android. A library backup lets you carry your books and reading positions to another device.
- **Efficient rendering.** Markdown and reflowable EPUB share text pagination. PDFs use the same single-page and spread layout as fixed-layout EPUB, with PDF.js drawing each original page and its selectable text.

## Local development

Use Bun 1.3.10 and Node.js 22.23 or later. To run the native app, install stable Rust and the tools for your platform. On macOS, install Xcode Command Line Tools. On Windows, install the MSVC C++ build tools and WebView2. [Tauri platform prerequisites](https://v2.tauri.app/start/prerequisites/)

From the repository root, install dependencies and launch the desktop app.

```sh
bun install --frozen-lockfile
bun run tauri dev
```

Installing dependencies activates the Git pre-commit hook. Each commit runs `bun run check` across the working tree. It checks formatting with Oxfmt, lints with Oxlint, type-checks the app and Playwright tests with tsrs, then runs `cargo fmt --check` and `cargo check --all-targets` for the host platform. Install rustfmt with `rustup component add rustfmt` if needed. To fix formatting, run `bun run fmt` and `cargo fmt --manifest-path src-tauri/Cargo.toml`.

The native app stores its SQLite catalog and original files in the application data directory. A library backup ZIP contains a standalone `catalog.sqlite3` snapshot and the referenced books, covers, and fonts under `objects/`. Restore the ZIP from Local storage on another device.

| Build target                   | Command                                                      |
| ------------------------------ | ------------------------------------------------------------ |
| macOS app                      | `bun run tauri build --bundles app`                          |
| Windows desktop                | `bun run tauri build`                                        |
| iOS simulator on Apple Silicon | `bun run tauri ios build --debug --target aarch64-sim`       |
| Android arm64 debug APK        | `bun run tauri android build --debug --apk --target aarch64` |
