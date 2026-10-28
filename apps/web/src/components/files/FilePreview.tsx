// Shows a file from the account's computer, rendered by type: web pages, images, PDFs, Markdown,
// CSV/TSV tables, JSON and code. The bytes come from /api/computer/raw over an authed fetch.
//
// Safety: the session token lives in this origin's localStorage, so nothing an agent wrote may run
// script here. Web pages render in a sandboxed srcdoc iframe without allow-same-origin (an opaque
// origin that can't reach our storage). blob: URLs share this origin, so they're only used for
// things that can't run script in it: images in <img>, PDFs in the browser's viewer, and downloads.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Code, Download, Eye } from "@/components/icons";
import { api } from "../../lib/api";
import { Modal } from "../controls";
import { Markdown } from "../Markdown";

export type FileKind = "html" | "image" | "pdf" | "markdown" | "table" | "json" | "text";

const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  ico: "image/x-icon",
  svg: "image/svg+xml",
};
/** Rendering text this long would stall the page; past it, the preview shows the start. */
const MAX_LINES = 5000;
const MAX_ROWS = 500;

const ext = (path: string) => path.split("/").pop()?.split(".").slice(1).pop()?.toLowerCase() ?? "";

export function fileKind(path: string): FileKind {
  const e = ext(path);
  if (e === "html" || e === "htm") return "html";
  if (e in IMAGE_TYPES) return "image";
  if (e === "pdf") return "pdf";
  if (e === "md" || e === "markdown" || e === "mdx") return "markdown";
  if (e === "csv" || e === "tsv") return "table";
  if (e === "json") return "json";
  return "text";
}

/** UTF-8 text, or null for binary (invalid UTF-8, or NUL bytes). */
function asText(bytes: ArrayBuffer): string | null {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return text.includes("\0") ? null : text;
  } catch {
    return null;
  }
}

/** CSV/TSV with quoted fields (RFC 4180), up to `max` rows. */
export function parseDelimited(text: string, sep: string, max = MAX_ROWS): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < text.length && rows.length < max; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") endRow();
    else if (ch !== "\r") cell += ch;
  }
  if ((cell || row.length) && rows.length < max) endRow();
  return rows;
}

const formatSize = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** A blob: URL for the bytes, revoked when they change or the preview closes. */
function useBlobUrl(bytes: ArrayBuffer | null, type: string): string | null {
  const url = useMemo(() => (bytes ? URL.createObjectURL(new Blob([bytes], { type })) : null), [bytes, type]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return url;
}

export function FilePreview({ path, className = "" }: { path: string; className?: string }) {
  const [state, setState] = useState<{ path: string; bytes: ArrayBuffer } | { path: string; error: string } | null>(null);
  const [source, setSource] = useState(false);
  useEffect(() => {
    let live = true;
    setSource(false);
    api.rawFile(path).then(
      (bytes) => live && setState({ path, bytes }),
      (err: Error) => live && setState({ path, error: err.message }),
    );
    return () => {
      live = false;
    };
  }, [path]);

  const current = state?.path === path ? state : null;
  const bytes = current && "bytes" in current ? current.bytes : null;
  const name = path.split("/").pop() || path;
  const kind = fileKind(path);
  const text = useMemo(() => (bytes && kind !== "image" && kind !== "pdf" ? asText(bytes) : null), [bytes, kind]);
  const downloadUrl = useBlobUrl(bytes, "application/octet-stream");
  const canToggle = (kind === "html" || kind === "markdown") && text != null;

  let body: ReactNode;
  if (!current) body = <Note>Loading…</Note>;
  else if ("error" in current) body = <Note>{current.error}</Note>;
  else if (kind === "image") body = <ImageView bytes={current.bytes} type={IMAGE_TYPES[ext(path)]} name={name} />;
  else if (kind === "pdf") body = <PdfView bytes={current.bytes} name={name} />;
  else if (text == null) body = <Note>Binary file ({formatSize(current.bytes.byteLength)}). Download it to open it.</Note>;
  else if (source || kind === "text") body = <TextView text={text} />;
  else if (kind === "html") body = <iframe title={name} sandbox="allow-scripts allow-forms" srcDoc={text} className="block h-[min(70dvh,900px)] w-full bg-document" />;
  else if (kind === "markdown") body = <Markdown text={text} className="max-h-[min(70dvh,900px)] overflow-auto px-5 py-4" />;
  else if (kind === "table") body = <TableView rows={parseDelimited(text, ext(path) === "tsv" ? "\t" : ",")} />;
  else body = <TextView text={prettyJson(text)} />;

  return (
    <div className={className}>
      <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-[12.5px]">
        <span className="min-w-0 flex-1 truncate font-mono text-muted-foreground" title={path}>{path}</span>
        {bytes && <span className="shrink-0 text-[11.5px] text-muted-foreground">{formatSize(bytes.byteLength)}</span>}
        {canToggle && (
          <button className="btn btn-ghost h-7 px-2" onClick={() => setSource((v) => !v)} aria-pressed={source}>
            {source ? <Eye size={13} /> : <Code size={13} />} {source ? "Preview" : "Source"}
          </button>
        )}
        {downloadUrl && (
          <a className="btn btn-ghost h-7 px-2" href={downloadUrl} download={name}>
            <Download size={13} /> Download
          </a>
        )}
      </div>
      {body}
    </div>
  );
}

/** A file's preview in a modal (a bottom sheet on phones). `path` null keeps it closed. */
export function FilePreviewModal({ path, onClose }: { path: string | null; onClose: () => void }) {
  return (
    <Modal open={!!path} onClose={onClose} title={path?.split("/").pop() || path || ""} width={960}>
      <div className="-mx-6 -mb-6 overflow-hidden border-t border-border">{path && <FilePreview path={path} />}</div>
    </Modal>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <div className="px-4 py-10 text-center text-sm text-muted-foreground">{children}</div>;
}

function ImageView({ bytes, type, name }: { bytes: ArrayBuffer; type: string; name: string }) {
  const url = useBlobUrl(bytes, type);
  return (
    <div className="flex max-h-[min(70dvh,900px)] justify-center overflow-auto bg-muted p-4">
      {url && <img src={url} alt={name} className="max-w-full object-contain" />}
    </div>
  );
}

function PdfView({ bytes, name }: { bytes: ArrayBuffer; name: string }) {
  const url = useBlobUrl(bytes, "application/pdf");
  return url ? <iframe title={name} src={url} className="block h-[min(70dvh,900px)] w-full bg-document" /> : null;
}

function TextView({ text }: { text: string }) {
  const lines = text.split("\n");
  const shown = lines.slice(0, MAX_LINES);
  return (
    <div className="max-h-[min(70dvh,900px)] overflow-auto">
      <table className="font-mono text-[12.5px] leading-[1.6]">
        <tbody>
          {shown.map((line, i) => (
            <tr key={i}>
              <td className="sticky left-0 bg-card pr-3 pl-4 text-right align-top text-tertiary select-none">{i + 1}</td>
              <td className="pr-4 whitespace-pre">{line || " "}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {lines.length > MAX_LINES && <Note>Showing the first {MAX_LINES.toLocaleString()} of {lines.length.toLocaleString()} lines.</Note>}
    </div>
  );
}

function TableView({ rows }: { rows: string[][] }) {
  const [head, ...rest] = rows;
  if (!head) return <Note>Empty file.</Note>;
  return (
    <div className="max-h-[min(70dvh,900px)] overflow-auto">
      <table className="w-full text-left text-[12.5px]">
        <thead className="sticky top-0 bg-muted">
          <tr>{head.map((h, i) => <th key={i} className="border-b border-border px-3 py-2 font-medium whitespace-nowrap">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rest.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j} className="px-3 py-1.5 align-top whitespace-nowrap">{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
      {rows.length >= MAX_ROWS && <Note>Showing the first {MAX_ROWS} rows.</Note>}
    </div>
  );
}

function prettyJson(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}
