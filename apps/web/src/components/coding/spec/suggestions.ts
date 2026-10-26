// Tracked suggestions in the spec document. The agent's rewrite of a passage is shown inline: the
// old text marked for deletion, the new text marked as an insertion, both sharing an id. Accepting
// removes the old and keeps the new; rejecting does the opposite. Saves always send the document
// as if pending suggestions were rejected, so nothing the agent wrote lands without a yes.
import { Mark, mergeAttributes, type Editor, type JSONContent } from "@tiptap/core";
import CodeBlock from "@tiptap/extension-code-block";
import { diffArrays } from "diff";

export const DEL = "suggestionDelete";
export const INS = "suggestionInsert";

const suggestionMark = (name: string, cls: string) =>
  Mark.create({
    name,
    inclusive: false,
    excludes: "",
    addAttributes: () => ({ id: { default: null, parseHTML: (el) => el.getAttribute("data-suggestion"), renderHTML: (a) => ({ "data-suggestion": a.id }) } }),
    parseHTML: () => [{ tag: `span.${cls}` }],
    renderHTML: ({ HTMLAttributes }) => ["span", mergeAttributes(HTMLAttributes, { class: cls }), 0],
  });

export const SuggestionDelete = suggestionMark(DEL, "spec-del");
export const SuggestionInsert = suggestionMark(INS, "spec-ins");

/** Code blocks take no marks by default; these two they must, or a code change couldn't be suggested. */
export const SuggestableCodeBlock = CodeBlock.extend({ marks: `${DEL} ${INS}` });

const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Adds the insert mark to every text node of some parsed content. */
function markInserted(nodes: JSONContent[], id: string): JSONContent[] {
  return nodes.map((n) => ({
    ...n,
    ...(n.type === "text" ? { marks: [...(n.marks ?? []), { type: INS, attrs: { id } }] } : {}),
    ...(n.content ? { content: markInserted(n.content, id) } : {}),
  }));
}

/**
 * Shows `markdown` as a suggested replacement for the range from–to. Inside one paragraph the
 * replacement goes inline right after the old text; across blocks it goes in after the last one.
 * Returns the suggestion's id.
 */
export function suggestReplacement(editor: Editor, from: number, to: number, markdown: string): string {
  const id = newId();
  const blocks = editor.markdown ? parse(editor, markdown) : [{ type: "paragraph", content: [{ type: "text", text: markdown }] }];
  const $from = editor.state.doc.resolve(from);
  const $to = editor.state.doc.resolve(to);
  const inline = blocks.length <= 1 && (blocks[0]?.type ?? "paragraph") === "paragraph" && $from.sameParent($to) && $from.parent.isTextblock;
  const chain = editor.chain().setTextSelection({ from, to }).setMark(DEL, { id });
  if (inline) {
    const content = markInserted(blocks[0]?.content ?? [], id);
    // Right after the old text, no separator: accepting or rejecting leaves the sentence as it was.
    if (content.length) chain.insertContentAt(to, content);
  } else {
    // After the top-level block that holds the end of the selection.
    const after = $to.depth >= 1 ? $to.after(1) : to;
    chain.insertContentAt(after, markInserted(blocks, id));
  }
  chain.setTextSelection(to).run();
  return id;
}

const parse = (editor: Editor, markdown: string): JSONContent[] =>
  ((editor.markdown?.parse(markdown) as JSONContent | undefined)?.content ?? []).filter((b) => b.type !== "paragraph" || (b.content?.length ?? 0) > 0);

/** True when a block has text to carry a mark (a rule or an empty block doesn't). */
const hasText = (n: JSONContent): boolean => (n.type === "text" ? !!n.text : (n.content ?? []).some(hasText));

/**
 * Shows a whole revised spec as tracked suggestions, one per changed run of blocks: the blocks it
 * drops marked for deletion, the blocks it adds inserted after them. Unchanged blocks stay as they
 * are. Blocks with no text (a horizontal rule) can't carry a mark, so they're left out of the
 * suggestion rather than landing unasked. Returns the suggestion ids, in document order.
 */
export function suggestRevision(editor: Editor, markdown: string): string[] {
  const md = editor.markdown;
  if (!md) return [];
  const key = (b: JSONContent) => md.serialize({ type: "doc", content: [b] }).trim();
  const old: { node: JSONContent; from: number; to: number }[] = [];
  // Empty paragraphs (the editor keeps one at the end to type into) aren't content: leave them out.
  editor.state.doc.forEach((node, offset) => {
    if (!(node.type.name === "paragraph" && node.childCount === 0)) old.push({ node: node.toJSON() as JSONContent, from: offset, to: offset + node.nodeSize });
  });
  const next = parse(editor, markdown);
  const changes = diffArrays(
    old.map((b) => key(b.node)),
    next.map(key),
  );

  // Turn the diff into hunks: a run of removed blocks and the blocks that replace them.
  const hunks: { remove: typeof old; add: JSONContent[]; at: number }[] = [];
  let i = 0; // index into old
  let j = 0; // index into next
  let h: (typeof hunks)[number] | null = null;
  for (const c of changes) {
    const count = c.count ?? c.value.length;
    if (!c.added && !c.removed) {
      i += count;
      j += count;
      h = null;
      continue;
    }
    if (!h) hunks.push((h = { remove: [], add: [], at: i }));
    if (c.removed) {
      h.remove.push(...old.slice(i, i + count));
      i += count;
    } else {
      h.add.push(...next.slice(j, j + count).filter(hasText));
      j += count;
    }
  }

  const ids: string[] = [];
  const tr = editor.state.tr;
  const end = old.length ? old[old.length - 1].to : 0;
  // Last hunk first, so earlier positions stay valid.
  for (const h of [...hunks].reverse()) {
    if (!h.remove.length && !h.add.length) continue;
    const id = newId();
    ids.unshift(id);
    if (h.add.length) {
      const pos = h.remove.length ? h.remove[h.remove.length - 1].to : h.at < old.length ? old[h.at].from : end;
      const nodes = markInserted(h.add, id).map((n) => editor.schema.nodeFromJSON(n));
      tr.insert(pos, nodes);
    }
    for (const b of h.remove) tr.addMark(b.from, b.to, editor.schema.marks[DEL].create({ id }));
  }
  if (ids.length) editor.view.dispatch(tr);
  return ids;
}

interface Range {
  from: number;
  to: number;
  /** The whole textblock is suggestion text: remove the block, not just its text. */
  block: boolean;
}

/** Where a suggestion's marked text is, last first (so deleting doesn't shift the rest). */
function ranges(editor: Editor, mark: string, id: string): Range[] {
  const out: Range[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const hasMark = (c: { marks: readonly { type: { name: string }; attrs: Record<string, unknown> }[] }) => c.marks.some((m) => m.type.name === mark && m.attrs.id === id);
    let all = node.childCount > 0;
    node.forEach((child, offset) => {
      if (child.isText && hasMark(child)) out.push({ from: pos + 1 + offset, to: pos + 1 + offset + child.nodeSize, block: false });
      else if (!(child.isText && /^\s*$/.test(child.text ?? ""))) all = false;
    });
    if (all && node.textContent.trim()) {
      // Replace this block's text ranges with the block itself, or with the outermost wrapper it
      // is the only child of (a list item, a quote), so no empty shell is left behind.
      for (let i = out.length - 1; i >= 0 && out[i].from > pos; i--) out.pop();
      const $pos = editor.state.doc.resolve(pos);
      let from = pos;
      let to = pos + node.nodeSize;
      for (let d = $pos.depth; d >= 1 && $pos.node(d).childCount === 1; d--) {
        from = $pos.before(d);
        to = $pos.after(d);
      }
      out.push({ from, to, block: true });
    }
    return false;
  });
  return out.reverse();
}

function settle(editor: Editor, id: string, remove: string, keep: string): void {
  const tr = editor.state.tr;
  for (const r of ranges(editor, remove, id)) tr.delete(r.from, r.to);
  const keepType = editor.schema.marks[keep];
  tr.doc.descendants((node, pos) => {
    if (node.isText && node.marks.some((m) => m.type === keepType && m.attrs.id === id)) {
      tr.removeMark(pos, pos + node.nodeSize, keepType.create({ id }));
    }
  });
  editor.view.dispatch(tr);
}

export const acceptSuggestion = (editor: Editor, id: string) => settle(editor, id, DEL, INS);
export const rejectSuggestion = (editor: Editor, id: string) => settle(editor, id, INS, DEL);

/** Pending suggestions in document order, with a short preview of the new text. */
export function listSuggestions(editor: Editor): { id: string; inserted: string; removed: string; pos: number }[] {
  const seen = new Map<string, { id: string; inserted: string; removed: string; pos: number }>();
  editor.state.doc.descendants((node, pos) => {
    if (!node.isText) return;
    for (const m of node.marks) {
      if (m.type.name !== INS && m.type.name !== DEL) continue;
      const id = String(m.attrs.id);
      const s = seen.get(id) ?? { id, inserted: "", removed: "", pos };
      if (m.type.name === INS) s.inserted += node.text ?? "";
      else s.removed += node.text ?? "";
      seen.set(id, s);
    }
  });
  return [...seen.values()];
}

/** The document as saved: pending suggestions count as rejected (inserted text out, deleted text kept). */
export function cleanContent(doc: JSONContent): JSONContent {
  const texts = (n: JSONContent): JSONContent[] => (n.type === "text" ? [n] : (n.content ?? []).flatMap(texts));
  const inserted = (t: JSONContent) => !!t.marks?.some((m) => m.type === INS);
  const strip = (nodes: JSONContent[]): JSONContent[] =>
    nodes.flatMap((n) => {
      if (n.type === "text") {
        if (inserted(n)) return [];
        const marks = n.marks?.filter((m) => m.type !== DEL);
        return [{ ...n, marks: marks?.length ? marks : undefined }];
      }
      // Empty paragraphs aren't content (Markdown would carry them as &nbsp;).
      if (n.type === "paragraph" && !n.content?.length) return [];
      if (!n.content) return [n];
      // A block (or list item, or quote) that only holds inserted text goes with it.
      const t = texts(n);
      if (t.length && t.every(inserted)) return [];
      return [{ ...n, content: strip(n.content) }];
    });
  return { ...doc, content: strip(doc.content ?? []) };
}

/** Whether the document has any pending suggestion. */
export const hasSuggestions = (editor: Editor) => listSuggestions(editor).length > 0;
