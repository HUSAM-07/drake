// Textarea (Kobra): a multiline text input, on the same field as Input (8px radius, paper,
// a hairline that turns ink on focus). `resize` picks the handle (both, vertical, horizontal,
// none); `autoGrow` grows the box with its content up to `maxRows`; `limit` adds a character
// counter that turns orange near the end and red past it (a soft limit: the text stays, the field
// goes invalid; use native `maxLength` for a hard stop). Invalid and disabled states, and it picks
// up its id and descriptions inside a Field (see input.tsx).
import { forwardRef, useCallback, useLayoutEffect, useRef, type ChangeEvent, type TextareaHTMLAttributes } from "react";
import { cn, useControllableState } from "./_shared";
import { useFieldControl } from "./input";

export type TextareaResize = "both" | "vertical" | "horizontal" | "none";

export interface TextareaProps extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "defaultValue"> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  resize?: TextareaResize;
  /** Grow with the content (no inner scrollbar until maxRows). */
  autoGrow?: boolean;
  maxRows?: number;
  /** A soft character limit with a counter under the field. */
  limit?: number;
  invalid?: boolean;
  /** Class for the wrapper that holds the counter. */
  wrapperClassName?: string;
}

const RESIZE: Record<TextareaResize, string> = { both: "resize", vertical: "resize-y", horizontal: "resize-x", none: "resize-none" };

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { value, defaultValue = "", onValueChange, onChange, resize = "vertical", autoGrow = false, maxRows = 10, limit, invalid, className, wrapperClassName, rows = 3, ...rest },
  forwarded,
) {
  const [text, setText] = useControllableState({ value, defaultValue, onChange: onValueChange });
  const inner = useRef<HTMLTextAreaElement | null>(null);
  const setRef = useCallback(
    (el: HTMLTextAreaElement | null) => {
      inner.current = el;
      if (typeof forwarded === "function") forwarded(el);
      else if (forwarded) forwarded.current = el;
    },
    [forwarded],
  );
  const count = [...text].length;
  const over = limit != null && count > limit;
  const near = limit != null && !over && count >= limit * 0.9;
  const props = useFieldControl({ ...rest, "aria-invalid": invalid || over || rest["aria-invalid"] || undefined });

  // Turning auto-grow off hands the height back to CSS (and the resize handle).
  useLayoutEffect(() => {
    const el = inner.current;
    if (el && !autoGrow) {
      el.style.height = "";
      el.style.overflowY = "";
    }
  }, [autoGrow]);

  // Auto-grow: measure the content height and cap it at maxRows.
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el || !autoGrow) return;
    const cs = getComputedStyle(el);
    const line = parseFloat(cs.lineHeight) || 20;
    const borders = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    const max = line * maxRows + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + borders;
    el.style.height = "auto";
    const full = el.scrollHeight + borders;
    el.style.height = `${Math.min(full, max)}px`;
    el.style.overflowY = full > max + 1 ? "auto" : "hidden";
  }, [text, autoGrow, maxRows]);

  const field = (
    <textarea
      ref={setRef}
      data-slot="textarea"
      dir="auto"
      rows={rows}
      value={text}
      onChange={(e: ChangeEvent<HTMLTextAreaElement>) => {
        onChange?.(e);
        setText(e.target.value);
      }}
      className={cn(
        "block min-h-16 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm leading-5 text-foreground",
        "transition-[border-color,box-shadow,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
        "outline-none placeholder:text-tertiary pointer-coarse:text-base",
        "focus:border-ring focus:ring-3 focus:ring-border",
        "aria-invalid:border-destructive aria-invalid:focus:ring-destructive/15",
        "disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-50",
        autoGrow ? "resize-none" : RESIZE[resize],
        // Horizontal handles need room to grow; the field stays inside the page on phones.
        (resize === "both" || resize === "horizontal") && !autoGrow && "max-w-full",
        className,
      )}
      {...props}
    />
  );
  if (limit == null) return field;
  const left = limit - count;
  return (
    <div data-slot="textarea-wrap" className={cn("inline-flex w-full max-w-full min-w-0 flex-col gap-1.5", wrapperClassName)}>
      {field}
      <div className="flex items-center justify-end gap-2 text-xs tabular-nums">
        <span aria-hidden className={cn("transition-colors duration-150", over ? "text-destructive" : near ? "text-warning" : "text-tertiary")}>
          {count}/{limit}
        </span>
        <span className="sr-only" aria-live="polite">
          {over ? `${-left} characters over the limit` : near ? `${left} characters left` : ""}
        </span>
      </div>
    </div>
  );
});
