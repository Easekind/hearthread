import type { Locale } from "./i18n";

export type Format = "EPUB" | "PDF" | "MD";
export const themeOptions = ["light", "paper", "dark", "system"] as const;
export type Theme = (typeof themeOptions)[number];
export interface EpubCover {
  offset: number;
  compressedSize: number;
  size: number;
  method: 0 | 8;
  mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
}
export interface BookMetadata {
  id: string;
  title: string;
  en: string;
  author: string;
  type: Format;
  folder: string;
  style: string;
  size: string;
  pinned: boolean;
  added: number;
  filename: string;
  object?: string;
  cover?: EpubCover;
  deleteAfter?: number;
}
export interface ReadingState {
  progress: number;
  chapter: string;
  readAt: number;
  location?: string;
  sectionIndex?: number;
}
export interface Book extends BookMetadata, ReadingState {}
export interface Preferences {
  locale: Locale;
  theme: Theme;
  paper: Theme;
  pageLayout: "single" | "double";
  size: number;
  leading: number;
  fontCategory: "serif" | "sans";
  fontFamily: string;
  view: "grid" | "list";
  sort: "recent" | "added" | "title";
  customFont?: string;
}
export interface Catalog {
  books: Book[];
  folders: string[];
  prefs: Preferences;
}
export const defaults: Preferences = {
  locale: "en",
  theme: "light",
  paper: "light",
  pageLayout: "single",
  size: 16,
  leading: 1.5,
  fontCategory: "serif",
  fontFamily: "default",
  customFont: undefined,
  view: "grid",
  sort: "recent",
};
