import { marked } from "marked";
import { useMemo } from "react";

// Its own module so pages without bot output (landing, sign-in) don't download the parser.

// ---------------------------------------------------------------- markdown (sanitised)

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

marked.use({
  gfm: true,
  breaks: true,
  renderer: {
    // Bot output is untrusted: never pass raw HTML through.
    html({ text }) {
      return escapeHtml(text);
    },
    link({ href, title, tokens }) {
      const safe = /^(https?:|mailto:|\/|#)/i.test(href) ? href : "#";
      const label = this.parser.parseInline(tokens);
      return `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer"${title ? ` title="${escapeHtml(title)}"` : ""}>${label}</a>`;
    },
    image({ href, text }) {
      const safe = /^https?:/i.test(href) ? href : "";
      return safe ? `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">🖼 ${escapeHtml(text || "image")}</a>` : escapeHtml(text);
    },
  },
});

export function Markdown({ text, className = "" }: { text: string; className?: string }) {
  const html = useMemo(() => marked.parse(text, { async: false }) as string, [text]);
  return <div className={`prose-shipwith ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}
