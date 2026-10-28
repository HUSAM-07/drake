// Attachment (Kobra): a compact file attachment. A thumbnail for images or a type tile for
// pdf / doc / xls / ppt / zip / code / other (tinted with the chart hues), the name truncated in
// the middle so the extension stays readable, the size, and actions (remove, retry) that show on
// hover and focus and stay visible on touch screens. States: idle (dashed, not sent yet),
// uploading (spinner and a progress bar), done and error. Sizes default / sm / xs, horizontal or
// vertical (a card with a large preview), and `render` to make the whole attachment a link.
// Nine parts: AttachmentGroup, Attachment, AttachmentMedia, AttachmentContent, AttachmentTitle,
// AttachmentDescription, AttachmentActions, AttachmentAction, AttachmentProgress.
import { createContext, forwardRef, useContext, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { File, FileCode, FileDoc, FileImage, FilePdf, FilePpt, FileXls, FileZip, RotateCcw, WarningCircle, X, type IconComponent } from "@/components/icons-kobra";
import { cn, formatBytes, renderElement, type RenderProp } from "./_shared";
import { Spinner } from "./spinner";

export type AttachmentState = "idle" | "uploading" | "done" | "error";
export type AttachmentSize = "default" | "sm" | "xs";
export type AttachmentOrientation = "horizontal" | "vertical";
export type FileKind = "image" | "pdf" | "doc" | "xls" | "ppt" | "zip" | "code" | "other";

const KIND_BY_EXT: Record<string, FileKind> = {
  png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", avif: "image", svg: "image", heic: "image",
  pdf: "pdf",
  doc: "doc", docx: "doc", rtf: "doc", odt: "doc", pages: "doc", txt: "doc", md: "doc",
  xls: "xls", xlsx: "xls", csv: "xls", tsv: "xls", numbers: "xls", ods: "xls",
  ppt: "ppt", pptx: "ppt", key: "ppt", odp: "ppt",
  zip: "zip", rar: "zip", "7z": "zip", tar: "zip", gz: "zip", tgz: "zip",
  ts: "code", tsx: "code", js: "code", jsx: "code", json: "code", py: "code", go: "code", rs: "code", sql: "code", sh: "code", html: "code", css: "code", yml: "code", yaml: "code",
};

/** What kind of file a name is, from its extension. */
export function fileKind(name: string): FileKind {
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  return KIND_BY_EXT[ext] ?? "other";
}

export const KIND_ICON: Record<FileKind, IconComponent> = { image: FileImage, pdf: FilePdf, doc: FileDoc, xls: FileXls, ppt: FilePpt, zip: FileZip, code: FileCode, other: File };
/** Each type gets a chart hue so a row of files reads at a glance. */
export const KIND_TINT: Record<FileKind, string> = {
  image: "bg-chart-6/12 text-chart-6",
  pdf: "bg-chart-7/12 text-chart-7",
  doc: "bg-chart-3/12 text-chart-3",
  xls: "bg-chart-2/12 text-chart-2",
  ppt: "bg-chart-1/12 text-chart-1",
  zip: "bg-chart-5/14 text-chart-5",
  code: "bg-chart-4/12 text-chart-4",
  other: "bg-muted text-muted-foreground",
};

interface Ctx {
  state: AttachmentState;
  size: AttachmentSize;
  orientation: AttachmentOrientation;
  progress?: number;
}
const AttachmentContext = createContext<Ctx>({ state: "done", size: "default", orientation: "horizontal" });
const GroupContext = createContext(false);

/* ---------------------------------------------------------------- group */

const groupVariants = cva("min-w-0", {
  variants: {
    layout: {
      grid: "grid w-full grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-3 *:data-[slot=attachment]:w-full",
      row: "flex w-full gap-2 overflow-x-auto py-0.5 *:data-[slot=attachment]:shrink-0",
      stack: "flex w-full flex-col gap-2 *:data-[slot=attachment]:w-full",
    },
  },
  defaultVariants: { layout: "grid" },
});

export interface AttachmentGroupProps extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof groupVariants> {}

export function AttachmentGroup({ className, layout = "grid", ...props }: AttachmentGroupProps) {
  return (
    <GroupContext.Provider value>
      <div role="list" data-slot="attachment-group" data-layout={layout} className={cn(groupVariants({ layout }), className)} {...props} />
    </GroupContext.Provider>
  );
}

/* ---------------------------------------------------------------- root */

const attachmentVariants = cva(
  [
    "group/attachment relative flex max-w-full min-w-0 rounded-xl border bg-card text-card-foreground transition-[background-color,box-shadow,border-color] duration-150",
    "focus-within:ring-2 focus-within:ring-ring/20 outline-none focus-visible:ring-3 focus-visible:ring-ring/25",
    "data-[state=error]:border-destructive/35 data-[state=idle]:border-dashed data-[state=idle]:border-strong",
    "[&:is(a,button)]:hover:bg-muted/60",
  ],
  {
    variants: {
      orientation: {
        horizontal: "items-center",
        vertical: "flex-col items-stretch",
      },
      size: {
        default: "gap-2.5 p-2 text-sm",
        sm: "gap-2 p-1.5 text-[13px]",
        xs: "gap-1.5 p-1 text-xs",
      },
    },
    compoundVariants: [
      { orientation: "horizontal", size: "default", className: "min-w-44 pe-8" },
      { orientation: "horizontal", size: "sm", className: "min-w-36 pe-7" },
      { orientation: "horizontal", size: "xs", className: "min-w-28 pe-6" },
      { orientation: "vertical", className: "w-40 p-1.5 pb-2" },
    ],
    defaultVariants: { orientation: "horizontal", size: "default" },
  },
);

export interface AttachmentProps extends HTMLAttributes<HTMLDivElement> {
  state?: AttachmentState;
  size?: AttachmentSize;
  orientation?: AttachmentOrientation;
  /** Upload progress, 0–100, while `state="uploading"`. */
  progress?: number;
  /** Draw another element, e.g. `render={<a href="/files/deck.pptx" download />}`. */
  render?: RenderProp;
}

export const Attachment = forwardRef<HTMLDivElement, AttachmentProps>(function Attachment(
  { className, state = "done", size = "default", orientation = "horizontal", progress, render, children, ...props },
  ref,
) {
  const inGroup = useContext(GroupContext);
  return (
    <AttachmentContext.Provider value={{ state, size, orientation, progress }}>
      {renderElement(render, "div", {
        ref,
        role: inGroup && !render ? "listitem" : undefined,
        "data-slot": "attachment",
        "data-state": state,
        "data-size": size,
        "data-orientation": orientation,
        "aria-busy": state === "uploading" || undefined,
        className: cn(attachmentVariants({ orientation, size }), className),
        ...props,
        children,
      })}
    </AttachmentContext.Provider>
  );
});

/* ---------------------------------------------------------------- media */

export interface AttachmentMediaProps extends HTMLAttributes<HTMLDivElement> {
  /** `image` shows `src` as a thumbnail; `icon` shows the type tile for `name` (or `kind`). */
  variant?: "image" | "icon";
  src?: string;
  alt?: string;
  /** The file name, to pick the type tile. */
  name?: string;
  kind?: FileKind;
}

export function AttachmentMedia({ className, variant, src, alt = "", name, kind, children, ...props }: AttachmentMediaProps) {
  const { state, size, orientation } = useContext(AttachmentContext);
  const v = variant ?? (src ? "image" : "icon");
  const k = kind ?? (name ? fileKind(name) : "other");
  const Icon = KIND_ICON[k];
  const box =
    orientation === "vertical"
      ? "aspect-[4/3] w-full rounded-lg [&_svg:not([class*='size-'])]:size-7"
      : size === "xs"
        ? "size-7 rounded-md [&_svg:not([class*='size-'])]:size-3.5"
        : size === "sm"
          ? "size-8 rounded-md [&_svg:not([class*='size-'])]:size-4"
          : "size-10 rounded-lg [&_svg:not([class*='size-'])]:size-5";
  return (
    <div
      data-slot="attachment-media"
      data-variant={v}
      data-kind={k}
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden",
        box,
        state === "error" ? "bg-destructive-subtle text-destructive" : v === "image" ? "bg-muted" : KIND_TINT[k],
        className,
      )}
      {...props}
    >
      {state === "error" ? (
        <WarningCircle weight="fill" />
      ) : v === "image" && src ? (
        <img src={src} alt={alt} decoding="async" loading="lazy" draggable={false} className={cn("size-full object-cover transition-opacity duration-250", state === "uploading" && "opacity-50")} />
      ) : (
        (children ?? <Icon weight="fill" />)
      )}
      {state === "uploading" && (
        <span className="absolute inset-0 grid place-items-center bg-card/40 text-foreground">
          <Spinner size={orientation === "vertical" ? 22 : size === "default" ? 16 : 13} label="Uploading" />
        </span>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- text */

export function AttachmentContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  const { orientation } = useContext(AttachmentContext);
  return <div data-slot="attachment-content" className={cn("flex min-w-0 flex-1 flex-col leading-tight", orientation === "vertical" && "px-1", className)} {...props} />;
}

/**
 * The file name, truncated in the middle so the end and the extension stay visible:
 * "quarterly-board-pre…-final-v7.pdf".
 */
export function AttachmentTitle({ className, children, title, ...props }: HTMLAttributes<HTMLSpanElement>) {
  const text = typeof children === "string" ? children : null;
  if (!text) {
    return (
      <span data-slot="attachment-title" className={cn("block min-w-0 truncate font-medium text-foreground", className)} title={title} {...props}>
        {children}
      </span>
    );
  }
  const dot = text.lastIndexOf(".");
  const ext = dot > 0 ? text.slice(dot) : "";
  const stem = dot > 0 ? text.slice(0, dot) : text;
  const keep = Math.min(6, Math.max(0, stem.length - 4));
  const head = stem.slice(0, stem.length - keep);
  const tail = stem.slice(stem.length - keep) + ext;
  return (
    <span data-slot="attachment-title" title={title ?? text} className={cn("flex min-w-0 font-medium whitespace-nowrap text-foreground", className)} {...props}>
      <span className="min-w-0 truncate">{head}</span>
      <span className="shrink-0">{tail}</span>
    </span>
  );
}

export function AttachmentDescription({ className, children, ...props }: HTMLAttributes<HTMLSpanElement>) {
  const { state, size, progress } = useContext(AttachmentContext);
  const fallback = state === "uploading" ? `Uploading${progress !== undefined ? ` · ${Math.round(progress)}%` : "…"}` : state === "error" ? "Upload failed" : null;
  const body = state === "uploading" || state === "error" ? (children ?? fallback) : children;
  if (size === "xs" && state === "done") return null;
  return (
    <span
      data-slot="attachment-description"
      className={cn("mt-0.5 block min-w-0 truncate text-xs text-muted-foreground tabular-nums", state === "error" && "text-destructive", size === "xs" && "text-[11px]", className)}
      {...props}
    >
      {body}
    </span>
  );
}

/* ---------------------------------------------------------------- actions */

export function AttachmentActions({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  const { orientation, state } = useContext(AttachmentContext);
  return (
    <div
      data-slot="attachment-actions"
      className={cn(
        "absolute end-1 top-1 z-10 flex items-center gap-0.5 transition-opacity duration-150",
        orientation === "vertical" && "end-2.5 top-2.5",
        // Hidden until hover or focus on pointer devices; always there on touch, and when something needs doing.
        state === "error" ? "opacity-100" : "opacity-0 group-hover/attachment:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100",
        className,
      )}
      {...props}
    />
  );
}

export interface AttachmentActionProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required: icon-only buttons need a name ("Remove deck.pptx"). */
  "aria-label": string;
}

export const AttachmentAction = forwardRef<HTMLButtonElement, AttachmentActionProps>(function AttachmentAction({ className, type = "button", ...props }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      data-slot="attachment-action"
      data-sound="tap"
      title={props["aria-label"]}
      className={cn(
        "grid size-5 place-items-center rounded-full bg-elevated/90 text-foreground-2 k-raise backdrop-blur-sm transition-[color,background-color,transform] duration-150 outline-none",
        "hover:bg-secondary hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30 active:scale-95 motion-reduce:active:scale-100",
        "disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-3",
        className,
      )}
      {...props}
    />
  );
});

/** A hairline progress bar along the bottom edge while uploading. */
export function AttachmentProgress({ className, value, ...props }: HTMLAttributes<HTMLDivElement> & { value?: number }) {
  const ctx = useContext(AttachmentContext);
  const v = Math.max(0, Math.min(100, value ?? ctx.progress ?? 0));
  if (ctx.state !== "uploading") return null;
  return (
    <div
      role="progressbar"
      aria-label="Upload progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v)}
      data-slot="attachment-progress"
      className={cn("pointer-events-none absolute inset-x-2.5 bottom-1 h-0.5 overflow-hidden rounded-full bg-border", className)}
      {...props}
    >
      <div className="h-full rounded-full bg-foreground transition-[width] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]" style={{ width: `${v}%` }} />
    </div>
  );
}

/** A convenience for the common case: one file in, every part arranged. */
export function AttachmentFile({
  name,
  bytes,
  src,
  state = "done",
  progress,
  onRemove,
  onRetry,
  ...props
}: Omit<AttachmentProps, "children"> & {
  name: string;
  /** The file size: bytes (formatted as 1.8 MB) or your own text. */
  bytes?: number | ReactNode;
  src?: string;
  onRemove?: () => void;
  onRetry?: () => void;
}) {
  return (
    <Attachment state={state} progress={progress} {...props}>
      <AttachmentMedia src={src} name={name} variant={src ? "image" : "icon"} />
      <AttachmentContent>
        <AttachmentTitle>{name}</AttachmentTitle>
        <AttachmentDescription>{typeof bytes === "number" ? formatBytes(bytes) : bytes}</AttachmentDescription>
      </AttachmentContent>
      {(onRemove || (state === "error" && onRetry)) && (
        <AttachmentActions>
          {state === "error" && onRetry && (
            <AttachmentAction aria-label={`Retry ${name}`} onClick={onRetry}>
              <RotateCcw weight="bold" />
            </AttachmentAction>
          )}
          {onRemove && (
            <AttachmentAction aria-label={`Remove ${name}`} onClick={onRemove}>
              <X weight="bold" />
            </AttachmentAction>
          )}
        </AttachmentActions>
      )}
      <AttachmentProgress />
    </Attachment>
  );
}
