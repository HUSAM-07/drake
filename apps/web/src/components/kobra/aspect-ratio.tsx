// Aspect Ratio (Kobra): keeps content within a fixed ratio (16 / 9 by default). A frame whose
// height follows its width; children (a photo, a video, a map) fill it. When `ratio` changes the
// frame eases to the new shape instead of jumping (CSS aspect-ratio, animated with motion), and
// under reduced motion it snaps. Accepts native <div> props.
import type { ComponentProps } from "react";
import { motion } from "motion/react";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";

export interface AspectRatioProps extends Omit<ComponentProps<"div">, "onAnimationStart" | "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationEnd"> {
  /** Width divided by height: 16 / 9, 4 / 3, 1, 9 / 16… */
  ratio?: number;
}

export function AspectRatio({ ratio = 16 / 9, className, style, ...props }: AspectRatioProps) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      data-slot="aspect-ratio"
      data-ratio={ratio}
      initial={false}
      animate={{ aspectRatio: ratio }}
      transition={{ duration: reduced ? 0 : DUR.slow, ease: EASE }}
      className={cn("relative w-full overflow-hidden [&>img]:absolute [&>img]:inset-0 [&>img]:size-full [&>img]:object-cover [&>video]:absolute [&>video]:inset-0 [&>video]:size-full [&>video]:object-cover", className)}
      style={{ aspectRatio: ratio, ...style }}
      {...props}
    />
  );
}
