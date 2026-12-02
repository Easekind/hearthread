import edition from "../../src/library/edition.json" with { type: "json" };

export const sampleBooks = edition.map((book, index) => ({
  ...book,
  id: String(book.id),
  added: index + 1,
  readAt: 0,
  filename: book.title + "." + book.type.toLowerCase(),
}));
export const sampleFolders = [
  ...new Set(sampleBooks.map((book) => book.folder)),
];
