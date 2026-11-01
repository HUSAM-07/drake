// Tokens from docs/DESIGN.md: blue is the brand, orange is the flare, the night sky is `night`.
import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

export const C = {
  night: "#05070d",
  bg: "#121212",
  card: "#1a1a1a",
  elevated: "#262626",
  muted: "#1f1f1f",
  fg: "#f5f5f5",
  fg2: "rgba(245,245,245,.8)",
  fg3: "rgba(245,245,245,.62)",
  fg4: "rgba(245,245,245,.4)",
  line: "rgba(245,245,245,.1)",
  lineFaint: "rgba(245,245,245,.05)",
  brand: "#0297de",
  flare: "#ff5e1f",
  success: "#1f8a65",
  successText: "#3fbf8f",
  destructive: "#cf2d56",
};

export const FONT = {
  sans: '"Hanken Grotesk", system-ui, sans-serif',
  mono: '"Fragment Mono", ui-monospace, monospace',
  // Kinetic words. Archivo's width axis at its narrowest, black weight (SIL OFL).
  word: '"Archivo", "Hanken Grotesk", sans-serif',
  // The wordmark only (PP Frama Text, logo licence).
  brand: '"PP Frama Text", "Hanken Grotesk", sans-serif',
};

export const loadFonts = () =>
  Promise.all([
    loadFont({ family: "Hanken Grotesk", url: staticFile("fonts/HankenGrotesk-latin-normal.woff2"), weight: "100 900" }),
    loadFont({ family: "Fragment Mono", url: staticFile("fonts/FragmentMono-latin-normal.woff2"), weight: "400" }),
    loadFont({ family: "Archivo", url: staticFile("fonts/archivo-latin-wdth-normal.woff2"), weight: "100 900", stretch: "62% 125%" }),
    loadFont({ family: "PP Frama Text", url: staticFile("fonts/PPFramaText-Regular.woff2"), weight: "400" }),
  ]);

export const FPS = 24;
export const W = 1920;
export const H = 1080;
export const s = (sec: number) => Math.round(sec * FPS);
