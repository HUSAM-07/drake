// Motion tokens for motion/react, matching the CSS ones (--ease-out, 150/250/400ms).
// Calm and critically damped: things settle, they don't bounce.

/** For layout and shared-element moves (selection pills, cards flying to a queue). */
export const morphSpring = { type: "spring" as const, stiffness: 420, damping: 38, mass: 0.8 };
/** For small state changes (a button scaling in, a chip appearing). */
export const liquidSpring = { type: "spring" as const, stiffness: 500, damping: 40, mass: 0.7 };
/** Enter and exit for floating things: a short fade and rise. */
export const materialize = {
  initial: { opacity: 0, y: 4, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: 4, scale: 0.98 },
  transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] as const },
};
