// QR Code (Kobra): a scannable code drawn in dots that ripples each time what it encodes changes.
// qrcode-generator gives the module matrix (error correction H when a logo sits in the middle, M
// otherwise; text is encoded as UTF-8); we draw it ourselves in SVG: modules as dots, the three
// finder patterns as rounded squares, a gradient across the whole code (blue to teal by default,
// from the chart tokens). On a new `value` the old modules shrink away and the new ones pop in
// from the centre outward, staggered by distance. `tone="light"` keeps a light plate in dark mode
// so every phone camera can read it. Empty and too-long values show a message on the plate.
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import qrcode from "qrcode-generator";
import { cn, DUR, EASE, useReducedMotion } from "./_shared";
import "./styles/qr-code.css";

export interface QrCodeProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  /** What the code encodes (a URL, an address, any text). */
  value: string;
  /** Pixel size of the square plate. */
  size?: number;
  /** Drawn in the centre with a quiet zone around it (raises error correction to H). */
  logo?: ReactNode;
  /** Gradient stops, any CSS colours (tokens: "var(--chart-3)"). */
  colors?: string[];
  /** Read by screen readers; defaults to the value. */
  label?: string;
  /** "light" forces a light plate with dark modules in dark mode. */
  tone?: "auto" | "light";
}

const QUIET = 2; // modules of margin around the code
const FINDER = 7;

type Matrix = boolean[][];
type Built = { matrix: Matrix } | { error: "empty" | "overflow" };

function build(value: string, highEcc: boolean): Built {
  if (!value) return { error: "empty" };
  try {
    const qr = qrcode(0, highEcc ? "H" : "M");
    // The library's default byte mode keeps the low byte of each char, so hand it UTF-8 bytes.
    const bytes = new TextEncoder().encode(value);
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    qr.addData(bin, "Byte");
    qr.make();
    const n = qr.getModuleCount();
    return { matrix: Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c))) };
  } catch {
    return { error: "overflow" };
  }
}

interface Layer {
  id: number;
  matrix: Matrix;
  phase: "static" | "in" | "out";
}

export function QrCode({ value, size = 200, logo, colors = ["var(--chart-3)", "var(--chart-6)"], label, tone = "auto", className, style, ...props }: QrCodeProps) {
  const reduced = useReducedMotion();
  const hasLogo = logo != null && logo !== false;
  const built = useMemo(() => build(value, hasLogo), [value, hasLogo]);
  const matrix = "matrix" in built ? built.matrix : null;

  // Layers: the current code, plus the previous one while it ripples out.
  const nextId = useRef(1);
  const [layers, setLayers] = useState<Layer[]>(() => (matrix ? [{ id: 0, matrix, phase: "static" }] : []));
  const lastMatrix = useRef(matrix);
  useEffect(() => {
    if (matrix === lastMatrix.current) return;
    lastMatrix.current = matrix;
    const id = nextId.current++;
    setLayers((prev) => {
      const current = prev.filter((l) => l.phase !== "out").map((l) => ({ ...l, phase: "out" as const }));
      const incoming: Layer[] = matrix ? [{ id, matrix, phase: reduced ? "static" : "in" }] : [];
      return reduced ? incoming : [...current.slice(-1), ...incoming];
    });
  }, [matrix, reduced]);
  const leaving = layers.some((l) => l.phase === "out");
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => setLayers((prev) => prev.filter((l) => l.phase !== "out")), 460);
    return () => window.clearTimeout(t);
  }, [leaving, layers]);

  const n = matrix?.length ?? 21;
  const box = n + QUIET * 2;
  const logoPx = (holeSize(n) / box) * size;
  const stops = colors.length ? colors : ["var(--foreground)"];

  return (
    <div
      role="img"
      aria-label={label ?? (value || "Empty QR code")}
      data-slot="qr-code"
      data-tone={tone}
      className={cn("relative shrink-0 overflow-hidden rounded-2xl ring-1 ring-border", className)}
      style={{ width: size, height: size, background: "var(--qr-paper)", ...style }}
      {...props}
    >
      {layers.map((l) => (
        <QrLayer key={l.id} layer={l} colors={stops} hole={hasLogo} />
      ))}

      {!matrix && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-[13px] text-muted-foreground" style={tone === "light" ? { color: "var(--qr-ink)" } : undefined}>
          {"error" in built && built.error === "overflow" ? "Too long for a QR code" : "Nothing to encode yet"}
        </div>
      )}

      {matrix && hasLogo && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.div
              key={value}
              data-slot="qr-code-logo"
              className="flex items-center justify-center overflow-hidden [&>*]:max-h-full [&>*]:max-w-full"
              style={{ width: logoPx * 0.86, height: logoPx * 0.86 }}
              initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.5, filter: "blur(4px)" }}
              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.5, filter: "blur(4px)" }}
              transition={{ duration: DUR.base, ease: EASE, delay: reduced ? 0 : 0.12 }}
            >
              {logo}
            </motion.div>
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

/** The logo's hole: about a quarter of the code, an odd number of modules so it centres. */
function holeSize(n: number) {
  return Math.max(5, Math.round(n * 0.24) | 1);
}

/** One code, in its own SVG (so an outgoing code of another size keeps its own grid). */
function QrLayer({ layer, colors, hole }: { layer: Layer; colors: string[]; hole: boolean }) {
  const gid = "qr" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const { matrix, phase } = layer;
  const n = matrix.length;
  const box = n + QUIET * 2;
  const mid = (n - 1) / 2;
  const far = Math.hypot(mid, mid) || 1;
  const hs = hole ? holeSize(n) : 0;
  const h0 = Math.floor((n - hs) / 2);
  const delay = (r: number, c: number): CSSProperties | undefined => {
    if (phase === "static") return undefined;
    const d = Math.hypot(r - mid, c - mid) / far;
    return { animationDelay: `${Math.round(phase === "in" ? 140 + d * 380 : d * 220)}ms` };
  };
  const inFinder = (r: number, c: number) => (r < FINDER + 1 && c < FINDER + 1) || (r < FINDER + 1 && c >= n - FINDER - 1) || (r >= n - FINDER - 1 && c < FINDER + 1);
  const inHole = (r: number, c: number) => hole && r >= h0 - 1 && r < h0 + hs + 1 && c >= h0 - 1 && c < h0 + hs + 1;

  const dots: ReactNode[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!matrix[r][c] || inFinder(r, c) || inHole(r, c)) continue;
      dots.push(<circle key={`${r}-${c}`} data-qr-dot cx={c + 0.5} cy={r + 0.5} r={0.4} style={delay(r, c)} />);
    }
  }
  const finders: [number, number][] = [
    [0, 0],
    [0, n - FINDER],
    [n - FINDER, 0],
  ];
  return (
    <svg viewBox={`${-QUIET} ${-QUIET} ${box} ${box}`} aria-hidden data-qr-layer={phase} className="absolute inset-0 size-full">
      <defs>
        <linearGradient id={`${gid}-g`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={n} y2={n}>
          {colors.map((c, i) => (
            <stop key={i} offset={colors.length === 1 ? 0 : i / (colors.length - 1)} style={{ stopColor: `color-mix(in oklab, ${c}, var(--qr-ink) var(--qr-shade))` }} />
          ))}
        </linearGradient>
      </defs>
      <g fill={`url(#${gid}-g)`}>
        {finders.map(([r, c]) => (
          <g key={`f${r}-${c}`} data-qr-dot style={delay(r + 3, c + 3)}>
            <rect x={c} y={r} width={7} height={7} rx={2.25} />
            <rect x={c + 1} y={r + 1} width={5} height={5} rx={1.5} style={{ fill: "var(--qr-paper)" }} />
            <rect x={c + 2} y={r + 2} width={3} height={3} rx={1} />
          </g>
        ))}
        {dots}
      </g>
    </svg>
  );
}
