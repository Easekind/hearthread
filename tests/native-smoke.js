// Compiled only into the optional native test executable.
(async () => {
  const ipc = window.__TAURI_INTERNALS__.invoke,
    log = [];
  const note = (message) =>
    ipc("plugin:event|emit", { event: "smoke-step", payload: String(message) });
  window.addEventListener("error", (e) => note(e.message));
  window.addEventListener("unhandledrejection", (e) => note(e.reason));
  // WKWebView suppresses animation frames when the macOS desktop session is hidden.
  // Keep PDF.js's real canvas renderer scheduled in this test-only executable.
  {
    const request = window.requestAnimationFrame.bind(window),
      cancel = window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) =>
      document.hidden
        ? -setTimeout(() => cb(performance.now()), 16)
        : request(cb);
    window.cancelAnimationFrame = (id) =>
      id < 0 ? clearTimeout(-id) : cancel(id);
  }
  const originalError = console.error;
  console.error = (...args) => {
    void note(args.join(" "));
    originalError(...args);
  };
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function until(check, label) {
    const end = Date.now() + 22000;
    while (Date.now() < end) {
      const alert = document.querySelector(".reader [role=alert]");
      if (alert) throw Error(alert.innerText);
      const value = await check();
      if (value) return value;
      await sleep(50);
    }
    throw Error(
      label +
        " " +
        JSON.stringify({
          hidden: document.hidden,
          renderer: renderer()?.localName,
          pages: pages().map(({ index, doc }) => [
            index,
            doc.readyState,
            doc.querySelector("canvas")?.width,
          ]),
          status: document.body.innerText.slice(-400),
        }),
    );
  }
  const query = (s) => document.querySelector(s);
  const renderer = () => query("foliate-view")?.renderer;
  const pages = () =>
    (renderer()?.getContents() ?? []).filter(
      ({ doc, index }) => doc && index != null,
    );
  const content = (selector) => pages()[0]?.doc.querySelector(selector);
  async function wheelTo(deltaY, label) {
    const doc = pages()[0].doc;
    doc.dispatchEvent(
      new doc.defaultView.WheelEvent("wheel", {
        deltaY,
        bubbles: true,
        cancelable: true,
      }),
    );
    await until(
      () => query(".page-position")?.textContent === label,
      "wheel to " + label,
    );
  }
  const button = (name, owner = document) =>
    [...owner.querySelectorAll("button")].find(
      (b) => b.textContent.trim() === name && !b.disabled,
    );
  const click = async (s) => {
    (await until(() => query(s), s)).click();
    await sleep(60);
  };
  try {
    await until(() => query(".studio-heading"), "library");
    const list = async () =>
      (
        await ipc("query_books", {
          query: {
            folder: "",
            search: "",
            sort: "added",
            locale: "en",
            offset: 0,
            limit: 24,
          },
        })
      ).books;
    const initial = await list();
    await note("catalog " + initial.length);
    if (initial.length) {
      const database = new Uint8Array(await ipc("catalog_snapshot"));
      const records = await ipc("inspect_snapshot", database);
      if (
        JSON.stringify(
          initial.slice().sort((a, b) => a.id.localeCompare(b.id)),
        ) !== JSON.stringify(records.books)
      )
        throw Error(
          "Standalone SQLite snapshot differs from the committed catalog",
        );
      log.push(
        "SQLite backup includes committed book, font and progress records",
      );
    }
    if (!initial.length) {
      if (!query(".library-empty") || query(".wall-item"))
        throw Error("Expected an empty library on first launch");
      if (document.documentElement.lang !== "en")
        throw Error("Expected English on first launch");
      await click('button[title="Settings"]');
      (await until(() => button("Language"), "language settings")).click();
      const localeMenu = await until(
        () => query('button[aria-label="Interface language, English"]'),
        "interface language",
      );
      localeMenu.focus();
      localeMenu.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowDown",
          bubbles: true,
          cancelable: true,
        }),
      );
      (await until(() => button("简体中文"), "Chinese option")).click();
      await until(
        () => document.documentElement.lang === "zh-CN",
        "apply Chinese",
      );
    } else {
      await click('button[title="设置"]');
      log.push("interface language survived SQLite reload");
    }
    (await until(() => button("阅读排版"), "reading preferences")).click();
    if (!initial.length) {
      const fontInput = await until(
        () => query('input[accept=".otf,.ttf,.woff2"]'),
        "font import",
      );
      const fontFiles = new DataTransfer();
      fontFiles.items.add(
        new File(
          [await (await fetch("/design/font-1.ttf")).blob()],
          "sample.ttf",
        ),
      );
      fontInput.files = fontFiles.files;
      fontInput.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await until(
      () => query('button[aria-label="字体，Sora（已导入）"]'),
      "selected font family",
    );
    await until(
      () => query(".setting-row")?.textContent.includes("Sora"),
      "imported font family",
    );
    await click('button[aria-label="关闭面板"]');
    log.push("imported Sora is identified in native typography settings");
    if (initial.length) {
      const saved = initial.find((book) => book.filename === "native-check.md");
      if (!saved?.readingVersion || !Number(saved.location))
        throw Error("Missing persisted reading position");
      log.push("SQLite catalog and position survived reload");
      const digest = saved.object;
      await click('[data-focus-book="' + digest + '"]');
      await click(".read-button");
      await until(
        () => content(".markdown-content")?.innerText.includes("原生验证"),
        "reopen Markdown",
      );
      await until(
        () => renderer()?.columnCount === 2 && renderer()?.page > 0,
        "resume two-page Markdown",
      );
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
      await click('.room-dock button[aria-label="目录"]');
      await until(
        () =>
          query(".contents-list [aria-current=location] span")?.textContent ===
          "随笔 30",
        "restore selected Markdown heading",
      );
      log.push("reopened original Markdown with its selected heading");
      await click('button[aria-label="关闭目录"]');
      await click('button[aria-label="返回图书"]');
      const remove = async () => {
        const menu = await until(
          () => query('[data-book-menu="' + digest + '"]'),
          "book menu",
        );
        menu.focus();
        menu.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
        );
        await click('[role="menuitem"].destructive');
        (await until(() => button("删除 1 本书"), "confirm deletion")).click();
        await until(
          () => !query('[data-focus-book="' + digest + '"]'),
          "book removed",
        );
      };
      await remove();
      (await until(() => button("撤销"), "undo deletion")).click();
      await until(
        () => query('[data-focus-book="' + digest + '"]'),
        "book restored",
      );
      if (!(await ipc("object_path", { digest })))
        throw Error("Missing restored book");
      await remove();
      await until(
        async () =>
          !(await ipc("select_books", { selection: { ids: [digest] } })).length,
        "purge expired book and progress",
      );
      const missing = await ipc("object_path", { digest }).then(
        () => false,
        (error) => error === "error.missingOriginal",
      );
      if (!missing) throw Error("Deleted original still accessible");
      log.push(
        "undo restored the Markdown original; expiry removed the file, catalog and position",
      );
      await ipc("plugin:event|emit", {
        event: "smoke-result",
        payload: { ok: true, log },
      });
      return;
    }
    const inputFiles = new DataTransfer();
    inputFiles.items.add(
      new File(
        [
          "# 原生验证\n\n" +
            Array.from(
              { length: 60 },
              (_, i) => "## 随笔 " + i + "\n\n阅读进度必须保留。",
            ).join("\n\n"),
        ],
        "native-check.md",
        { type: "text/markdown" },
      ),
    );
    for (const [path, name, mime] of [
      ["/samples/walden.epub", "native.epub", "application/epub+zip"],
      ["/samples/pdf.pdf", "native.pdf", "application/pdf"],
    ]) {
      const r = await fetch(path);
      inputFiles.items.add(new File([await r.blob()], name, { type: mime }));
    }
    await click(".import-button");
    const input = query("#import-files");
    input.files = inputFiles.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    const destination = query("#import-folder");
    destination.focus();
    destination.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        cancelable: true,
      }),
    );
    (await until(() => button("新建分类"), "new collection")).click();
    const field = await until(
      () => query(".collection-editor input"),
      "collection name",
    );
    if (
      field.getAttribute("autocapitalize") !== "none" ||
      field.getAttribute("autocorrect") !== "off"
    )
      throw Error(
        "Expected literal input for collection names: " + field.outerHTML,
      );
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    ).set.call(field, "iOS 笔记");
    field.dispatchEvent(new Event("input", { bubbles: true }));
    await click(".collection-editor [type=submit]");
    await until(
      () => query("#import-folder")?.textContent === "iOS 笔记",
      "select new collection",
    );
    async function deleteFromCollectionMenu() {
      (
        await until(() => query(".collection-more"), "collection actions")
      ).dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowDown",
          bubbles: true,
          cancelable: true,
        }),
      );
      await click(".collection-actions .destructive");
    }
    await deleteFromCollectionMenu();
    await until(
      () => destination.textContent === "全部分类",
      "clear deleted import destination",
    );
    await click("#toast-root button");
    await until(
      () => destination.textContent === "iOS 笔记",
      "restore import destination",
    );
    (await until(() => button("导入 3 本"), "queue")).click();
    await until(() => !query(".app-modal"), "commit native import");
    const records = await list();
    if (
      records.length !== 3 ||
      records.some((book) => book.folder !== "iOS 笔记")
    )
      throw Error(
        "Expected all three SQLite book records in the new collection",
      );
    const markdownBook = records.find((book) => book.type === "MD");
    await until(() => {
      const title = query(
        '[data-wall-id="' + markdownBook.id + '"] .markdown-jacket-title',
      );
      return title?.textContent === "原生验证" && title.clientHeight > 0;
    }, "show the opening Markdown heading on its cover");
    await note("displayed the imported Markdown title on its cover");
    const pdfBook = records.find((book) => book.type === "PDF");
    await until(
      () =>
        query('[data-wall-id="' + pdfBook.id + '"] img.import-cover')
          ?.naturalWidth === 320,
      "decode cached PDF first page",
    );
    const coverPath = await ipc("pdf_cover_path", { digest: pdfBook.object });
    if (!coverPath?.endsWith(pdfBook.object + ".webp"))
      throw Error("Missing cached WebP");
    await note("decoded cached PDF cover from " + coverPath);
    const jacket = records.find((book) => book.cover);
    if (jacket) {
      await until(
        () =>
          query('[data-wall-id="' + jacket.id + '"] img.import-cover')
            ?.naturalWidth > 0,
        "decode EPUB cover from the original",
      );
      await note("decoded EPUB cover from its stored byte range");
    }
    const filter = query("#collection-filter");
    filter.focus();
    filter.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        bubbles: true,
        cancelable: true,
      }),
    );
    await deleteFromCollectionMenu();
    await until(
      () => filter.textContent === "全部分类",
      "clear deleted collection filter",
    );
    const detached = await list();
    if (detached.length !== 3 || detached.some((row) => row.folder !== ""))
      throw Error("Expected all books to survive without a collection");
    (await until(() => button("撤销"), "undo collection removal")).click();
    await until(
      () => filter.textContent === "iOS 笔记" && query(".wall-item"),
      "restore collection",
    );
    for (const book of records.sort((a, b) =>
      a.type === "MD" ? 1 : b.type === "MD" ? -1 : 0,
    )) {
      await note("opening " + book.type);
      await click('[data-focus-book="' + book.id + '"]');
      await click(".read-button");
      if (book.type === "EPUB") {
        await until(
          () => query(".page-position")?.textContent === "第 1 页",
          "EPUB relocate",
        );
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
        await click('.room-dock button[aria-label="阅读排版"]');
        button("双屏").click();
        await until(() => renderer()?.columnCount === 2, "two-page EPUB");
        await click('button[aria-label="关闭阅读排版"]');
        await wheelTo(5, "第 3–4 页");
        await wheelTo(-3, "第 1–2 页");
        await click('.room-dock button[aria-label="目录"]');
        await click(".contents-list button:nth-child(3)");
        await until(
          () => pages().some(({ index }) => index === 2),
          "open Reading chapter",
        );
        await query("foliate-view").next();
        await query("foliate-view").prev();
        for (let i = 0; i < 2; i++) {
          await click('.room-dock button[aria-label="目录"]');
          await until(
            () =>
              query(".contents-list [aria-current=location] span")
                ?.textContent === "阅读",
            "selected EPUB chapter after returning to its opening spread",
          );
          await click('button[aria-label="关闭目录"]');
        }
        await click('.room-dock button[aria-label="阅读排版"]');
        button("单屏").click();
        await click('button[aria-label="关闭阅读排版"]');
      }
      if (book.type === "PDF") {
        await until(
          () =>
            content(".textLayer")?.textContent.includes("Architecture") &&
            content("canvas")
              ?.getContext("2d")
              .getImageData(
                0,
                0,
                content("canvas").width,
                content("canvas").height,
              )
              .data.some((value, i) => i % 4 === 0 && value < 100 && value > 0),
          "PDF text and raster render",
        );
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
        await click('.room-dock button[aria-label="阅读显示"]');
        button("双屏").click();
        await until(
          () =>
            pages()[1]?.doc.querySelector(".textLayer")?.textContent.length > 0,
          "second PDF text layer",
        );
        const sheets = pages().map(({ doc }) =>
          doc.defaultView.frameElement.getBoundingClientRect(),
        );
        if (sheets[1].left < sheets[0].right - 1)
          throw Error("PDF pages overlap");
        button("单屏").click();
        await click('button[aria-label="关闭阅读显示"]');
        await wheelTo(5, "第 2 页");
        await until(
          () => pages()[0]?.index === 1 && content(".textLayer")?.textContent,
          "read PDF page two",
        );
        await click('button[aria-label="返回图书"]');
        await until(() => !query(".reading-layer"), "close PDF");
        await click('[data-focus-book="' + book.id + '"]');
        await click(".read-button");
        await until(
          () => pages()[0]?.index === 1 && content(".textLayer")?.textContent,
          "resume PDF page two",
        );
        log.push("PDF reopened on its second original page");
      }
      if (book.type === "MD") {
        await until(() => content(".markdown-content h1"), "Markdown render");
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
        await click('.room-dock button[aria-label="阅读排版"]');
        (await until(() => button("双屏"), "two-page option")).click();
        await until(() => renderer()?.columnCount === 2, "two-page layout");
        await click('button[aria-label="关闭阅读排版"]');
        await wheelTo(5, "第 3–4 页");
        await until(() => renderer()?.page > 0, "next Markdown spread");
        await click('.room-dock button[aria-label="目录"]');
        await click(".contents-list button:nth-child(32)");
        await until(() => {
          const heading = content(".markdown-content h2:nth-of-type(31)");
          if (!heading) return false;
          const rect = heading.getBoundingClientRect();
          const frame =
            heading.ownerDocument.defaultView.frameElement.getBoundingClientRect();
          return (
            frame.left + rect.left >= 0 && frame.left + rect.left < innerWidth
          );
        }, "visible Markdown destination");
        await click('.room-dock button[aria-label="目录"]');
        await until(
          () =>
            query(".contents-list [aria-current=location] span")
              ?.textContent === "随笔 30",
          "selected Markdown heading",
        );
        await click('button[aria-label="关闭目录"]');
      }
      const term = { MD: "阅读进度", EPUB: "pond", PDF: "Architecture" }[
        book.type
      ];
      function editSearch(field, value) {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        ).set.call(field, value);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
      async function openSearch() {
        window.dispatchEvent(
          new KeyboardEvent("keydown", { key: "f", metaKey: true }),
        );
        return until(() => query(".room-search input"), "open book search");
      }
      editSearch(await openSearch(), term);
      const hit = await until(() => {
        if (book.type !== "MD") return query(".search-hit");
        return Array.from(document.querySelectorAll(".search-group"))
          .find(
            (el) => el.querySelector("summary span").textContent === "随笔 30",
          )
          ?.querySelector(".search-hit");
      }, "find passage");
      hit.click();
      const range = await until(() => {
        for (const { doc } of pages()) {
          const found = doc.defaultView.CSS.highlights.get("found-passage");
          const match =
            found &&
            [...found].find(
              (r) => r.toString().toLowerCase() === term.toLowerCase(),
            );
          if (match) return match;
        }
      }, "highlight matched text");
      const field = await openSearch();
      const doc = range.startContainer.ownerDocument;
      const selection = doc.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      if (
        selection.toString() !== range.toString() ||
        !doc.defaultView.CSS.highlights.has("found-passage")
      )
        throw Error(
          "Missing selection or highlight before clearing " + book.type,
        );
      editSearch(field, "");
      await until(
        () =>
          pages().some((page) => page.doc === doc) &&
          pages().every(
            ({ doc }) =>
              doc.getSelection().isCollapsed &&
              !doc.defaultView.CSS.highlights.has("found-passage"),
          ) &&
          query("#book-results")?.childElementCount === 0,
        "clear selection and highlight",
      );
      await note(book.type + " cleared selection and highlight");
      await click('button[aria-label="关闭书内搜索"]');
      await sleep(400);
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      await until(() => !query(".reading-layer"), "close reader");
      log.push(book.type + " read");
    }
    await sleep(350);
    console.log(log);
    location.reload();
  } catch (e) {
    await ipc("plugin:event|emit", {
      event: "smoke-result",
      payload: { ok: false, error: String(e), log },
    });
  }
})();
