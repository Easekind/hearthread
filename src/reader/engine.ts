import type { Book, Preferences } from "../model";
export interface Destination {
  label: string;
  target: string | number;
}
export interface SearchHit {
  groupId: string;
  group: string;
  excerpt: { pre: string; match: string; post: string };
  section: number;
  target: string | number;
  anchor(doc: Document): Range | null;
}
export interface Position {
  atStart: boolean;
  atEnd: boolean;
  location: string;
  chapter: string;
  progress: number;
  index: number;
}
export interface ReaderEngine {
  cancelTurn(): void;
  turn(direction: number): void;
  go(target: string | number, hit?: SearchHit): void;
  clearHighlight(clearSelection: boolean): void;
  search(query: string, signal: AbortSignal): Promise<SearchHit[]>;
}
export interface EngineProps {
  book: Book;
  prefs: Preferences;
  source: string;
  ready(api: ReaderEngine, contents: Destination[]): void;
  pages(range: number[]): void;
  position(p: Position): void;
  toggle(): void;
  turnFailed(e: unknown): void;
  fail(e: unknown): void;
}
