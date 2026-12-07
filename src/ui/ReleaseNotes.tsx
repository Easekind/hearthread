import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { openExternal } from "../reader/links";

export default function ReleaseNotes({ children }: { children: string }) {
  return (
    <Markdown
      skipHtml
      remarkPlugins={[remarkGfm]}
      components={{
        img: ({ alt }) => alt,
        a: ({ href, children }) =>
          href && /^(https?:\/\/|mailto:)/i.test(href) ? (
            <a
              href={href}
              onClick={(event) => {
                event.preventDefault();
                void openExternal(href);
              }}
            >
              {children}
            </a>
          ) : (
            children
          ),
      }}
    >
      {children}
    </Markdown>
  );
}
