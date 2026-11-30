// The computer's /workspace as a tree (chat side panel → Files). A folder lists its contents the
// first time it opens; a file opens in the file preview. The tree is agentsUI's Tree View (clean):
// one tab stop with arrow keys and type-ahead, level guides so a deep file shows where it sits, and
// branches that grow open instead of jumping.
import { useCallback, useEffect, useState } from "react";
import { File, Folder, FolderOpen, RefreshCw } from "@/components/icons";
import { TreeView, type TreeNode } from "@/components/ui/tree-view-clean";
import { api } from "../../lib/api";
import { FilePreviewModal } from "./FilePreview";

type Entry = { name: string; type: "file" | "dir"; size?: number };
type Listing = Entry[] | "loading" | { error: string };

const ROOT = "/workspace";
const NOTE = "//note"; // `//` never occurs in a real path
const join = (dir: string, name: string) => `${dir === "/" ? "" : dir}/${name}`;
const formatSize = (n?: number) => (n == null ? undefined : n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
/** Folders first, then by name. */
const order = (a: Entry, b: Entry) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1);

export default function FileTree() {
  const [listings, setListings] = useState<Record<string, Listing>>({});
  const [expanded, setExpanded] = useState<string[]>([]);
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

  /** Opening a folder for the first time lists it. */
  const setOpenBranches = (next: string[]) => {
    for (const dir of next) if (!expanded.includes(dir) && !listings[dir]) void load(dir);
    setExpanded(next);
  };

  /** Reload the root and every open folder (an agent may have changed them). */
  const refresh = () => {
    void load(ROOT);
    for (const dir of expanded) void load(dir);
  };

  /** A folder's rows. Until it has loaded, one disabled note keeps it a branch and says why it's empty. */
  const nodes = (dir: string): TreeNode[] => {
    const listing = listings[dir];
    const note = (label: string): TreeNode[] => [{ id: dir + NOTE, label, disabled: true }];
    if (!listing || listing === "loading") return note("Loading…");
    if ("error" in listing) return note(listing.error);
    if (listing.length === 0) return dir === ROOT ? [] : note("Empty");
    return listing.map((e): TreeNode => {
      const path = join(dir, e.name);
      return e.type === "dir"
        ? { id: path, label: e.name, icon: <Folder size={16} />, openIcon: <FolderOpen size={16} />, children: nodes(path) }
        : { id: path, label: e.name, icon: <File size={16} />, meta: formatSize(e.size) };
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
      ) : root.length === 0 ? (
        <div className="px-1 py-6 text-center text-[13px] text-muted-foreground">Empty. Ask a bot to make something.</div>
      ) : (
        <TreeView
          aria-label="Files on the computer"
          items={nodes(ROOT)}
          expanded={expanded}
          onExpandedChange={setOpenBranches}
          selected={open}
          // A folder's row opens and closes it (the tree does that itself); a file's opens the preview.
          onSelect={(id, node) => {
            if (!node.children && !id.endsWith(NOTE)) setOpen(id);
          }}
        />
      )}
      <FilePreviewModal path={open} onClose={() => setOpen(null)} />
    </div>
  );
}
