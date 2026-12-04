import { t } from "../i18n";
import type { Book } from "../model";

const percentNumber = new Intl.NumberFormat("en", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function readingPercent(book: Book) {
  if (!book.location && book.progress === 0) return undefined;
  return percentNumber.format(book.progress) + "%";
}

export function chapterLabel(book: Book) {
  if (book.type === "PDF" && (!book.object || book.location)) {
    return t("reader.page", { number: book.object ? book.location : 3 });
  }
  if (!book.chapter && book.sectionIndex !== undefined)
    return t("reader.chapter", { number: book.sectionIndex + 1 });
  if (book.object && !book.location && !book.progress) return "";
  return book.chapter;
}
