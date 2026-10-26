// Card (Kobra): a surface grouping related content. Parts you arrange yourself: Card, CardImage
// (alias CardMedia: a full-bleed photo on top), CardHeader, CardTitle, CardDescription (with an
// optional icon or `location` pin row), CardAction (top-end slot in the header), CardContent and
// CardFooter (a toned strip for actions). Every part accepts native <div> props. Two sizes:
// default (16px rhythm) and sm (12px). Depth is tone and a hairline, never a shadow.
import { createContext, useContext, type ComponentProps, type ReactNode } from "react";
import { MapPin } from "@/components/icons-kobra";
import { cn } from "./_shared";

type CardSize = "default" | "sm";
const CardCtx = createContext<CardSize>("default");

export interface CardProps extends ComponentProps<"div"> {
  size?: CardSize;
}

export function Card({ className, size = "default", ...props }: CardProps) {
  return (
    <CardCtx.Provider value={size}>
      <div
        data-slot="card"
        data-size={size}
        className={cn(
          "group/card flex min-w-0 flex-col overflow-hidden rounded-xl bg-card text-sm text-foreground ring-1 ring-border",
          size === "sm" ? "gap-3 py-3" : "gap-4 py-4",
          // A photo on top sits flush; a footer sits flush at the bottom.
          "has-[>[data-slot=card-image]:first-child]:pt-0 has-[>[data-slot=card-footer]:last-child]:pb-0",
          className,
        )}
        {...props}
      />
    </CardCtx.Provider>
  );
}

const pad = (size: CardSize) => (size === "sm" ? "px-3" : "px-4");

export interface CardImageProps extends ComponentProps<"img"> {
  /** CSS aspect ratio of the frame, e.g. "3 / 2" (the default) or "16 / 9". */
  ratio?: string;
}

export function CardImage({ className, ratio = "3 / 2", alt = "", style, ...props }: CardImageProps) {
  return (
    <img
      data-slot="card-image"
      alt={alt}
      draggable={false}
      decoding="async"
      className={cn("block w-full bg-muted object-cover", className)}
      style={{ aspectRatio: ratio, ...style }}
      {...props}
    />
  );
}

/** Kobra calls the photo slot CardMedia in places; same part. */
export const CardMedia = CardImage;

export function CardHeader({ className, ...props }: ComponentProps<"div">) {
  const size = useContext(CardCtx);
  return (
    <div
      data-slot="card-header"
      className={cn("grid auto-rows-min items-start gap-0.5 has-data-[slot=card-action]:grid-cols-[minmax(0,1fr)_auto] has-data-[slot=card-action]:gap-x-3", pad(size), className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-title" className={cn("min-w-0 text-base leading-snug font-medium text-pretty break-words group-data-[size=sm]/card:text-sm", className)} {...props} />;
}

export interface CardDescriptionProps extends ComponentProps<"div"> {
  /** A leading icon for a meta row (a pin, a clock…). */
  icon?: ReactNode;
  /** Shorthand for a location row: prefixes a map pin. */
  location?: boolean;
}

export function CardDescription({ className, icon, location, children, ...props }: CardDescriptionProps) {
  const lead = icon ?? (location ? <MapPin className="size-3.5" /> : null);
  return (
    <div data-slot="card-description" className={cn("col-start-1 min-w-0 text-sm text-muted-foreground", lead && "flex items-center gap-1.5", className)} {...props}>
      {lead && (
        <span aria-hidden className="flex shrink-0 [&_svg]:size-3.5">
          {lead}
        </span>
      )}
      {lead ? <span className="min-w-0 truncate">{children}</span> : children}
    </div>
  );
}

export function CardAction({ className, ...props }: ComponentProps<"div">) {
  return <div data-slot="card-action" className={cn("col-start-2 row-span-2 row-start-1 self-start justify-self-end", className)} {...props} />;
}

export function CardContent({ className, ...props }: ComponentProps<"div">) {
  const size = useContext(CardCtx);
  return <div data-slot="card-content" className={cn("leading-relaxed text-foreground-2", pad(size), className)} {...props} />;
}

export function CardFooter({ className, ...props }: ComponentProps<"div">) {
  const size = useContext(CardCtx);
  return (
    <div
      data-slot="card-footer"
      className={cn("flex flex-wrap items-center gap-2 border-t border-border-faint bg-muted/50", size === "sm" ? "px-3 py-2.5" : "px-4 py-3", className)}
      {...props}
    />
  );
}
