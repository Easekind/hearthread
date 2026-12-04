import { useEffect, useRef, useState } from "react";
import { files, type BookPage, type BookQuery } from "../storage/files";

export const pageSize = 24;
type Filter = Omit<BookQuery, "offset" | "limit">;
export function useShelfPage(
  { folder, search, sort, locale }: Filter,
  list: boolean,
  revision: number,
  enabled: boolean,
) {
  const [page, setPage] = useState(0),
    [result, setResult] = useState<BookPage>({ books: [], total: 0 }),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [retry, setRetry] = useState(0);
  const marker = useRef<HTMLDivElement>(null);
  const key = JSON.stringify([folder, search, sort, locale, list]);
  const [previous, setPrevious] = useState(key);
  if (previous !== key) {
    setPrevious(key);
    setPage(0);
    setResult({ books: [], total: 0 });
    setLoading(true);
  }
  useEffect(() => {
    if (!enabled) return;
    let live = true,
      offset = list ? page * pageSize : 0,
      pending = false;
    let observer: IntersectionObserver | undefined;
    async function load() {
      if (pending || !live) return;
      pending = true;
      try {
        const next = await files.query({
          folder,
          search,
          sort,
          locale,
          limit: pageSize,
          offset,
        });
        if (!live) return;
        if (list && offset && offset >= next.total) {
          setPage(Math.max(0, Math.ceil(next.total / pageSize) - 1));
          return;
        }
        const append = !list && offset > 0;
        setResult((old) => ({
          total: next.total,
          books: append ? [...old.books, ...next.books] : next.books,
        }));
        offset += next.books.length;
        observer?.disconnect();
        if (
          !list &&
          next.books.length &&
          offset < next.total &&
          marker.current
        ) {
          observer = new IntersectionObserver(
            (entries) => {
              if (entries.some((e) => e.isIntersecting)) void load();
            },
            { rootMargin: "180px" },
          );
          observer.observe(marker.current);
        }
      } catch (e) {
        if (live) {
          setError(String(e));
          observer?.disconnect();
        }
      } finally {
        pending = false;
        if (live) setLoading(false);
      }
    }
    setError("");
    setLoading(true);
    void load();
    return () => {
      live = false;
      observer?.disconnect();
    };
  }, [folder, search, sort, locale, list, page, revision, retry, enabled]);
  return {
    items: result.books,
    total: result.total,
    page,
    setPage,
    marker,
    error,
    loading,
    reload: () => setRetry((v) => v + 1),
  };
}
