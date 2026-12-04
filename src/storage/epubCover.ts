import type { EpubCover } from "../model";
import type { Publication } from "../reader/foliate";

const mediaTypes = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
} as const;
const maxBytes = 32 * 1024 * 1024;

export async function locateCover(
  file: File,
  book: Publication,
): Promise<EpubCover | undefined> {
  const entries = book.entries;
  if (!entries) return;
  const declared = book.resources?.cover;
  const href =
    declared?.href ??
    [...entries.keys()].find((name) =>
      /(?:cover|couv)\.(?:jpe?g|png|gif|webp)$/i.test(name),
    );
  if (!href) return;
  const entry = entries.get(href);
  const ext = href.split(".").pop()?.toLowerCase() as keyof typeof mediaTypes;
  const mime = declared?.mediaType || mediaTypes[ext];
  const mediaType = Object.values(mediaTypes).find((type) => type === mime);
  if (!entry || !mediaType || entry.encrypted) return;
  const {
    offset,
    compressedSize,
    uncompressedSize: size,
    compressionMethod: method,
  } = entry;
  if (
    (method !== 0 && method !== 8) ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !size ||
    size > maxBytes ||
    !compressedSize ||
    compressedSize > maxBytes ||
    (method === 0 && compressedSize !== size)
  )
    return;
  // ZIP stores the local filename and extra-field lengths immediately before the payload.
  const header = new DataView(
    await file.slice(offset, offset + 30).arrayBuffer(),
  );
  if (
    header.byteLength !== 30 ||
    header.getUint32(0, true) !== 0x04034b50 ||
    header.getUint16(8, true) !== method ||
    header.getUint16(6, true) & 1
  )
    return;
  const start =
    offset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  if (start + compressedSize > file.size) return;
  return { offset: start, compressedSize, size, method, mediaType };
}
