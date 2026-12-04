import { toString } from "mdast-util-to-string";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

const parser = unified().use(remarkParse).use(remarkGfm);

export function markdownTitle(source: string) {
  const first = parser.parse(source).children[0];
  if (first?.type !== "heading" || first.depth !== 1) return "";
  return toString(first, { includeHtml: false }).replace(/\s+/g, " ").trim();
}
