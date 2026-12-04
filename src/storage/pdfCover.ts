import { files } from "./files";

const requests = new Map<string, Promise<string>>();
let rebuildQueue = Promise.resolve();

async function loadCover(digest: string) {
  const cached = await files.pdfCoverUrl(digest);
  if (cached) {
    const image = new Image();
    image.src = cached;
    try {
      await image.decode();
      return cached;
    } catch {
      // A partial or unreadable file can be replaced from the original PDF.
    }
  }
  // A restored shelf may have many missing covers. Open one PDF at a time.
  const rebuild = rebuildQueue.then(async () => {
    const { pdfCoverPixels } = await import("../reader/pdf");
    const source = await files.url(digest);
    try {
      const pixels = await pdfCoverPixels(source.url);
      const url = await files.savePdfCover(digest, pixels);
      return cached ? url + "?rebuilt=" + Date.now() : url;
    } finally {
      source.release();
    }
  });
  rebuildQueue = rebuild.then(
    () => {},
    () => {},
  );
  return rebuild;
}

export function pdfCoverUrl(digest: string) {
  let request = requests.get(digest);
  if (!request) {
    request = loadCover(digest).finally(() => requests.delete(digest));
    requests.set(digest, request);
  }
  return request;
}
