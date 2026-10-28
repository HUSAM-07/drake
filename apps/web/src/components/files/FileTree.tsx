// The computer's /workspace as a tree (chat side panel → Files). A folder lists its contents the
// first time it opens; a file opens in the file preview. Loaded lazily with the tab, since React
// Aria (the tree's keyboard and focus handling) is only needed here.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { Key } from "react-aria-components";
import { RefreshCw } from "@/components/icons";
import { TreeView, TreeViewItem } from "@/components/ui/tree-view";
import { api } from "../../lib/api";
import { FilePreviewModal } from "./FilePreview";

type Entry = { name: string; type: "file" | "dir"; size?: number };
type Listing = Entry[] | "loading" | { error: string };

const ROOT = "/workspace";
const join = (dir: string, name: string) => `${dir === "/" ? "" : dir}/${name}`;
const formatSize = (n?: number) => (n == null ? undefined : n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
/** Folders first, then by name. */
const order = (a: Entry, b: Entry) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1);

export default function FileTree() {
  const [listings, setListings] = useState<Record<string, Listing>>({});
  const [expanded, setExpanded] = useState<Set<Key>>(new Set());
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async (dir: string) => {
    setListings((l) => ({ ...l, [dir]: "loading" }));
    try {
      const items = await api.files(dir);
      setListings((l) => ({ ...l, [dir]: [...items].sort(order) }));
    } catch (e) {
      setListings((l) => ({ ...l, [dir]: { error: (e as Error).message } }));
    }
  }, []);
  useEffect(() => void load(ROOT), [load]);

  const toggle = (dir: string) => {
    const next = new Set(expanded);
    if (next.has(dir)) next.delete(dir);
    else {
      next.add(dir);
      if (!listings[dir]) void load(dir);
    }
    setExpanded(next);
  };

  /** Reload the root and every open folder (an agent may have changed them). */
  const refresh = () => {
    void load(ROOT);
    for (const dir of expanded) void load(String(dir));
  };

  /** A folder's rows. Until it has loaded, one placeholder row keeps its chevron (`//` never occurs in a real path). */
  const rows = (dir: string): ReactNode => {
    const listing = listings[dir];
    const note = (label: string) => <TreeViewItem id={`${dir}//note`} label={label} icon={null} isDisabled />;
    if (!listing || listing === "loading") return note("Loading…");
    if ("error" in listing) return note(listing.error);
    if (listing.length === 0) return dir === ROOT ? [] : note("Empty");
    return listing.map((e) => {
      const path = join(dir, e.name);
      return e.type === "dir" ? (
        <TreeViewItem key={path} id={path} label={e.name}>
          {rows(path)}
        </TreeViewItem>
      ) : (
        <TreeViewItem key={path} id={path} label={e.name} trailingContent={formatSize(e.size)} className={open === path ? "bg-muted" : undefined} />
      );
    });
  };

  const root = listings[ROOT];
  return (
    <div>
      <div className="mb-2 flex items-center gap-2 px-1">
        <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-muted-foreground">{ROOT}</span>
        <button className="btn btn-ghost h-7 w-7 p-0" onClick={refresh} aria-label="Refresh files" title="Refresh">
          <RefreshCw size={14} />
        </button>
      </div>
      {!root || root === "loading" ? (
        <div className="px-1 py-6 text-center text-[13px] text-muted-foreground">Loading files…</div>
      ) : "error" in root ? (
        <div className="px-1 py-6 text-center text-[13px] text-muted-foreground">{root.error}</div>
      ) : (
        <TreeView
          aria-label="Files on the computer"
          size="sm"
          selectionMode="none"
          expandedKeys={expanded}
          onExpandedChange={(keys) => {
            for (const k of keys) if (!expanded.has(k) && !listings[String(k)]) void load(String(k));
            setExpanded(new Set(keys));
          }}
          onAction={(key) => {
            const path = String(key);
            if (path.endsWith("//note")) return;
            const parent = path.slice(0, path.lastIndexOf("/")) || "/";
            const entry = (listings[parent] as Entry[] | undefined)?.find?.((e) => join(parent, e.name) === path);
            if (entry?.type === "dir") toggle(path);
            else setOpen(path);
          }}
          renderEmptyState={() => "Empty. Ask a bot to make something."}
        >
          {rows(ROOT)}
        </TreeView>
      )}
      <FilePreviewModal path={open} onClose={() => setOpen(null)} />
    </div>
  );
}
