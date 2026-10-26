// The spec as an editable document. Select text for a toolbar: format it, or ask the agent to
// rewrite it. The agent's rewrite comes back as a tracked suggestion in place, which you accept or
// reject; click into one to get its actions.
import type { Editor } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import Placeholder from "@tiptap/extension-placeholder";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp, Bold, Check, Code, Italic, Loader2, Sparkle, Strikethrough, X } from "@/components/icons";
import { acceptSuggestion, DEL, INS, rejectSuggestion, SuggestableCodeBlock, SuggestionDelete, SuggestionInsert } from "./suggestions";

/** The selection the agent is asked to rewrite: its text (Markdown) and a little around it. */
export interface SpecSelection {
  from: number;
  to: number;
  text: string;
  before: string;
  after: string;
}

export function useSpecEditor({ markdown, editable, onUpdate }: { markdown: string; editable: boolean; onUpdate: (editor: Editor) => void }) {
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ codeBlock: false, underline: false, link: { openOnClick: false, autolink: true }, heading: { levels: [1, 2, 3, 4] } }),
      SuggestableCodeBlock,
      SuggestionDelete,
      SuggestionInsert,
      Markdown.configure({ indentation: { style: "space", size: 2 } }),
      Placeholder.configure({ placeholder: "Write the spec…" }),
    ],
    content: markdown,
    contentType: "markdown",
    editable,
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: { attributes: { class: "spec-doc prose-shipwith", spellcheck: "true", "aria-label": "Spec" } },
    onUpdate: ({ editor }) => onUpdateRef.current(editor),
  });
  useEffect(() => {
    if (editor && editor.isEditable !== editable) editor.setEditable(editable, false);
  }, [editor, editable]);
  return editor;
}

/** The suggestion under the cursor, if any. */
function suggestionAt(editor: Editor): string | null {
  const { $from, empty } = editor.state.selection;
  if (!empty) return null;
  for (const node of [$from.nodeAfter, $from.nodeBefore]) {
    const m = node?.marks.find((m) => m.type.name === INS || m.type.name === DEL);
    if (m) return String(m.attrs.id);
  }
  return null;
}

/** The selection as Markdown, with plain-text context either side. */
export function readSelection(editor: Editor, from: number, to: number): SpecSelection {
  const { doc } = editor.state;
  const slice = doc.slice(from, to);
  const $from = doc.resolve(from);
  const inline = $from.sameParent(doc.resolve(to));
  const content = slice.content.toJSON() ?? [];
  const text = editor.markdown ? editor.markdown.serialize({ type: "doc", content: inline ? [{ type: "paragraph", content }] : content }).trim() : doc.textBetween(from, to, "\n\n");
  return {
    from,
    to,
    text: text || doc.textBetween(from, to, "\n\n"),
    before: doc.textBetween(Math.max(0, from - 400), from, "\n"),
    after: doc.textBetween(to, Math.min(doc.content.size, to + 400), "\n"),
  };
}

function ToolButton({ label, active, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`grid size-7 place-items-center rounded-md transition-colors ${active ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"}`}
    >
      {children}
    </button>
  );
}

/**
 * The floating toolbar over a selection, and the actions on a suggestion. `onAsk` rewrites the
 * selection; it resolves once the suggestion is in the document.
 */
function SelectionMenu({ editor, onAsk }: { editor: Editor; onAsk: (instruction: string, selection: SpecSelection) => Promise<void> }) {
  const [asking, setAsking] = useState<SpecSelection | null>(null);
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const askingRef = useRef(asking);
  askingRef.current = asking;
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      inCode: e.isActive("codeBlock"),
      suggestion: suggestionAt(e),
    }),
  });

  const close = () => {
    setAsking(null);
    setInstruction("");
  };
  const submit = async () => {
    if (!asking || !instruction.trim() || busy) return;
    setBusy(true);
    try {
      await onAsk(instruction.trim(), asking);
      close();
    } finally {
      setBusy(false);
    }
  };

  return (
    <BubbleMenu
      editor={editor}
      options={{ placement: "top", offset: 8, flip: true, shift: { padding: 12 } }}
      shouldShow={({ editor: e, state }) => {
        if (askingRef.current) return true;
        if (!e.isEditable) return false;
        if (suggestionAt(e)) return true;
        return !state.selection.empty && e.view.hasFocus();
      }}
    >
      <div className="flex items-center gap-0.5 rounded-xl bg-popover p-1 text-[13px] shadow-flyout">
        {asking ? (
          <form
            className="flex w-[min(360px,80vw)] items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <Sparkle size={14} className="ml-1.5 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              className="h-7 min-w-0 flex-1 bg-transparent px-1.5 outline-none placeholder:text-text-tertiary"
              placeholder={busy ? "Rewriting…" : "How should this change?"}
              value={instruction}
              disabled={busy}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  close();
                  editor.commands.focus();
                }
              }}
            />
            {busy ? (
              <Loader2 size={14} className="mx-1.5 animate-spin text-muted-foreground" />
            ) : (
              <button type="submit" aria-label="Ask" disabled={!instruction.trim()} className="grid size-7 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground disabled:opacity-40">
                <ArrowUp size={13} weight="bold" />
              </button>
            )}
          </form>
        ) : s.suggestion ? (
          <>
            <span className="px-2 text-muted-foreground">Suggested change</span>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => rejectSuggestion(editor, s.suggestion!)} className="flex h-7 items-center gap-1 rounded-md px-2 text-muted-foreground hover:bg-accent hover:text-foreground">
              <X size={13} /> Reject
            </button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => acceptSuggestion(editor, s.suggestion!)} className="flex h-7 items-center gap-1 rounded-md bg-primary px-2 text-primary-foreground hover:bg-primary-hover">
              <Check size={13} /> Accept
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const { from, to } = editor.state.selection;
                setAsking(readSelection(editor, from, to));
              }}
              className="flex h-7 items-center gap-1.5 rounded-md px-2 font-medium hover:bg-accent"
            >
              <Sparkle size={14} /> Ask agent
            </button>
            {!s.inCode && (
              <>
                <span className="mx-0.5 h-4 w-px bg-border" />
                <ToolButton label="Bold" active={s.bold} onClick={() => editor.chain().focus().toggleBold().run()}>
                  <Bold size={14} weight="bold" />
                </ToolButton>
                <ToolButton label="Italic" active={s.italic} onClick={() => editor.chain().focus().toggleItalic().run()}>
                  <Italic size={14} weight="bold" />
                </ToolButton>
                <ToolButton label="Strikethrough" active={s.strike} onClick={() => editor.chain().focus().toggleStrike().run()}>
                  <Strikethrough size={14} weight="bold" />
                </ToolButton>
                <ToolButton label="Inline code" active={s.code} onClick={() => editor.chain().focus().toggleCode().run()}>
                  <Code size={14} weight="bold" />
                </ToolButton>
              </>
            )}
          </>
        )}
      </div>
    </BubbleMenu>
  );
}

export function SpecDocument({ editor, onAsk }: { editor: Editor; onAsk: (instruction: string, selection: SpecSelection) => Promise<void> }) {
  return (
    <>
      <EditorContent editor={editor} />
      <SelectionMenu editor={editor} onAsk={onAsk} />
    </>
  );
}
