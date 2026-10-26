// Halftone Dots (Kobra): a picture rebuilt as a field of dots, each sized by how dark the picture
// is under it, that morphs from one picture to the next (dots shrink, swap and swell in a wave
// from the centre). A press bursts the dots outward from the pointer and they spring back
// together (`onBurst`); `displace` makes them flee the pointer; `gradient` colours the inked dots
// top to bottom (by default chart-7 → chart-4, read from the tokens so dark mode follows); `accent`
// draws the corner markers. Faint "paper" dots fill the frame and fade out past its edges.
// `src` is an image URL or an element to draw, such as a Phosphor icon (rendered to SVG, then
// sampled). Canvas, sized for devicePixelRatio; the loop only runs while something moves and the
// field is on screen; under reduced motion pictures swap without the morph and nothing scatters.
import { isValidElement, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import { useInView } from "motion/react";
import { cn, useReducedMotion } from "./_shared";

export interface HalftoneDotsProps {
  /** An image URL, or an element (an icon) drawn as the picture. */
  src: string | ReactElement;
  /** A second picture shown faintly where the first has no ink. */
  backdrop?: string;
  /** Two CSS colours, top → bottom. Defaults to the chart tokens. */
  gradient?: [string, string];
  /** CSS colour of the corner markers ("none" hides them). */
  accent?: string;
  /** Dots flee the pointer. */
  displace?: boolean;
  /** Called each time a press scatters the field. */
  onBurst?: () => void;
  /** Read by screen readers. */
  label?: string;
  className?: string;
}

const CELL = 6; // CSS px per dot
const SUP = 4; // subsamples per cell side
const SPILL = 24; // px the field runs past the frame
const PAD = 0.07; // picture inset inside the frame
const MORPH = 380;
const STAGGER = 240;
const K = 90; // spring stiffness
const C = 2 * Math.sqrt(K); // critically damped
const LENS = 64;
const PUSH = 2600;

type Field = { r: Float32Array; a: Float32Array; rgb: Float32Array };
type RGB = [number, number, number];

/** Any CSS colour (tokens included) as RGB, via the browser. */
function resolveColor(el: HTMLElement, css: string): RGB {
  const probe = document.createElement("span");
  probe.style.color = css;
  probe.style.display = "none";
  el.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  const c = document.createElement("canvas");
  c.width = c.height = 1;
  const x = c.getContext("2d", { willReadFrequently: true });
  if (!x) return [128, 128, 128];
  x.fillStyle = computed;
  x.fillRect(0, 0, 1, 1);
  const d = x.getImageData(0, 0, 1, 1).data;
  return [d[0]!, d[1]!, d[2]!];
}

function loadImage(url: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    if (!url.startsWith("data:") && !url.startsWith("blob:")) img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** An element's rendered <svg> as a data URL: large, and drawn in black so darkness reads. */
function svgUrl(host: HTMLElement | null) {
  const svg = host?.querySelector("svg");
  if (!svg) return null;
  let markup = svg.outerHTML.replace(/currentColor/g, "black").replace(/\swidth="[^"]*"/, ' width="512"').replace(/\sheight="[^"]*"/, ' height="512"');
  if (!markup.includes("xmlns=")) markup = markup.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
}

export function HalftoneDots({ src, backdrop, gradient, accent = "var(--chart-3)", displace = false, onBurst, label = "Halftone picture", className }: HalftoneDotsProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const glyph = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const inView = useInView(box, { margin: "100px" });
  const [url, setUrl] = useState<string | null>(typeof src === "string" ? src : null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [theme, setTheme] = useState(0);

  // The live state of the field, kept outside React.
  const s = useRef({
    cols: 0,
    rows: 0,
    hx: new Float32Array(0),
    hy: new Float32Array(0),
    maxR: 0,
    now: { r: new Float32Array(0), a: new Float32Array(0), rgb: new Float32Array(0) } as Field,
    from: null as Field | null,
    to: null as Field | null,
    delay: new Float32Array(0),
    started: 0,
    ox: new Float32Array(0),
    oy: new Float32Array(0),
    vx: new Float32Array(0),
    vy: new Float32Array(0),
    pointer: null as { x: number; y: number } | null,
    marks: [0, 0, 0] as RGB | null,
    raf: 0,
    running: false,
    built: "",
  });
  const flags = useRef({ displace, reduced: !!reduced, inView });
  flags.current = { displace, reduced: !!reduced, inView };

  // Element sources: read the rendered SVG once it's in the DOM.
  useLayoutEffect(() => {
    if (typeof src === "string") setUrl(src);
    else setUrl(svgUrl(glyph.current));
  }, [src]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Rebuild colours when the theme flips.
  useEffect(() => {
    const mo = new MutationObserver(() => setTheme((t) => t + 1));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => setTheme((t) => t + 1);
    mq.addEventListener("change", on);
    return () => {
      mo.disconnect();
      mq.removeEventListener("change", on);
    };
  }, []);

  const draw = useCallback(() => {
    const cv = canvas.current;
    const st = s.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = cv.width / dpr;
    const H = cv.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const { r, a, rgb } = st.now;
    let lastFill = "";
    for (let i = 0; i < r.length; i++) {
      const rad = r[i]!;
      if (rad < 0.15 || a[i]! < 0.01) continue;
      const fill = `rgb(${rgb[i * 3]! | 0} ${rgb[i * 3 + 1]! | 0} ${rgb[i * 3 + 2]! | 0})`;
      if (fill !== lastFill) {
        ctx.fillStyle = fill;
        lastFill = fill;
      }
      ctx.globalAlpha = a[i]!;
      ctx.beginPath();
      ctx.arc(st.hx[i]! + st.ox[i]!, st.hy[i]! + st.oy[i]!, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Corner markers: two accent dots at each corner of the frame.
    if (st.marks) {
      ctx.fillStyle = `rgb(${st.marks[0]} ${st.marks[1]} ${st.marks[2]})`;
      const m = Math.max(2, st.maxR * 0.85);
      const x0 = SPILL - CELL;
      const y0 = SPILL - CELL;
      const x1 = W - SPILL + CELL;
      const y1 = H - SPILL + CELL;
      for (const [x, y, dir] of [
        [x0, y0, 1],
        [x1, y0, -1],
        [x0, y1, 1],
        [x1, y1, -1],
      ] as const) {
        for (const k of [0, 1]) {
          ctx.beginPath();
          ctx.arc(x + dir * k * CELL, y, m, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }, []);

  /** One animation frame: morph, springs, draw; keeps going while anything moves. */
  const tick = useCallback(
    (t: number, dtMs: number) => {
      const st = s.current;
      const f = flags.current;
      let busy = false;
      // Morph.
      if (st.from && st.to) {
        const n = st.now.r.length;
        let done = true;
        for (let i = 0; i < n; i++) {
          const p = Math.min(1, Math.max(0, (t - st.started - st.delay[i]!) / MORPH));
          if (p < 1) done = false;
          const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
          const dip = 1 - 0.35 * Math.sin(Math.PI * p);
          st.now.r[i] = (st.from.r[i]! + (st.to.r[i]! - st.from.r[i]!) * e) * dip;
          st.now.a[i] = st.from.a[i]! + (st.to.a[i]! - st.from.a[i]!) * e;
          for (let c = 0; c < 3; c++) st.now.rgb[i * 3 + c] = st.from.rgb[i * 3 + c]! + (st.to.rgb[i * 3 + c]! - st.from.rgb[i * 3 + c]!) * e;
        }
        if (done) {
          st.now = st.to;
          st.from = st.to = null;
        } else busy = true;
      }
      // Springs, plus the pointer lens.
      const dt = Math.min(0.032, dtMs / 1000);
      const P = f.displace && !f.reduced ? st.pointer : null;
      for (let i = 0; i < st.ox.length; i++) {
        let ax = -K * st.ox[i]! - C * st.vx[i]!;
        let ay = -K * st.oy[i]! - C * st.vy[i]!;
        if (P) {
          const dx = st.hx[i]! - P.x;
          const dy = st.hy[i]! - P.y;
          const d = Math.hypot(dx, dy);
          if (d < LENS && d > 0.001) {
            const k = (1 - d / LENS) ** 2 * PUSH;
            ax += (dx / d) * k;
            ay += (dy / d) * k;
          }
        }
        st.vx[i] = st.vx[i]! + ax * dt;
        st.vy[i] = st.vy[i]! + ay * dt;
        st.ox[i] = st.ox[i]! + st.vx[i]! * dt;
        st.oy[i] = st.oy[i]! + st.vy[i]! * dt;
        if (Math.abs(st.vx[i]!) > 0.4 || Math.abs(st.vy[i]!) > 0.4 || Math.abs(st.ox[i]!) > 0.05 || Math.abs(st.oy[i]!) > 0.05) busy = true;
        else if (!P) st.ox[i] = st.oy[i] = st.vx[i] = st.vy[i] = 0;
      }
      if (P) busy = true;
      draw();
      return busy;
    },
    [draw],
  );

  const start = useCallback(() => {
    const st = s.current;
    if (st.running || !flags.current.inView) return;
    st.running = true;
    let last = performance.now();
    const loop = (t: number) => {
      const busy = tick(t, t - last);
      last = t;
      if (busy && flags.current.inView) st.raf = requestAnimationFrame(loop);
      else st.running = false;
    };
    st.raf = requestAnimationFrame(loop);
  }, [tick]);

  useEffect(() => {
    if (inView) start();
  }, [inView, start]);
  useEffect(() => () => cancelAnimationFrame(s.current.raf), []);

  // Build (or morph to) the field whenever the picture, size or theme changes.
  useEffect(() => {
    const cv = canvas.current;
    const el = box.current;
    if (!cv || !el || !size || !size.w || !size.h) return;
    let cancelled = false;
    (async () => {
      const [img, back] = await Promise.all([url ? loadImage(url) : Promise.resolve(null), backdrop ? loadImage(backdrop) : Promise.resolve(null)]);
      if (cancelled) return;
      const st = s.current;
      const W = size.w + SPILL * 2;
      const H = size.h + SPILL * 2;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const geometryKey = `${size.w}x${size.h}@${dpr}`;
      const relayout = !st.built.startsWith(geometryKey);
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      cv.style.width = `${W}px`;
      cv.style.height = `${H}px`;

      const cols = Math.max(1, Math.round(W / CELL));
      const rows = Math.max(1, Math.round(H / CELL));
      const cw = W / cols;
      const ch = H / rows;
      const n = cols * rows;
      if (relayout) {
        st.cols = cols;
        st.rows = rows;
        st.hx = new Float32Array(n);
        st.hy = new Float32Array(n);
        for (let y = 0; y < rows; y++)
          for (let x = 0; x < cols; x++) {
            st.hx[y * cols + x] = (x + 0.5) * cw;
            st.hy[y * cols + x] = (y + 0.5) * ch;
          }
        st.ox = new Float32Array(n);
        st.oy = new Float32Array(n);
        st.vx = new Float32Array(n);
        st.vy = new Float32Array(n);
      }
      st.maxR = (Math.min(cw, ch) / 2) * 0.92;

      // Colours from the tokens (so they follow the theme).
      const top = resolveColor(el, gradient?.[0] ?? "var(--chart-7)");
      const bottom = resolveColor(el, gradient?.[1] ?? "var(--chart-4)");
      const paper = resolveColor(el, "var(--muted-foreground)");
      st.marks = accent === "none" ? null : resolveColor(el, accent);

      // Sample the picture (and backdrop) into the frame, cell by cell.
      const fx = SPILL + size.w * PAD;
      const fy = SPILL + size.h * PAD;
      const fw = size.w * (1 - PAD * 2);
      const fh = size.h * (1 - PAD * 2);
      const bw = cols * SUP;
      const bh = rows * SUP;
      const sample = (pic: HTMLImageElement | null) => {
        if (!pic) return null;
        const c = document.createElement("canvas");
        c.width = bw;
        c.height = bh;
        const x = c.getContext("2d", { willReadFrequently: true });
        if (!x) return null;
        const scale = bw / W;
        const iw = pic.naturalWidth || pic.width || 1;
        const ih = pic.naturalHeight || pic.height || 1;
        const fit = Math.min(fw / iw, fh / ih);
        const dw = iw * fit;
        const dh = ih * fit;
        try {
          x.drawImage(pic, (fx + (fw - dw) / 2) * scale, (fy + (fh - dh) / 2) * scale, dw * scale, dh * scale);
          return x.getImageData(0, 0, bw, bh).data;
        } catch {
          return null; // a cross-origin picture taints the canvas
        }
      };
      const px = sample(img);
      const bk = sample(back);
      const next: Field = { r: new Float32Array(n), a: new Float32Array(n), rgb: new Float32Array(n * 3) };
      const ink = (data: Uint8ClampedArray, cx: number, cy: number) => {
        let sum = 0;
        for (let sy = 0; sy < SUP; sy++)
          for (let sx = 0; sx < SUP; sx++) {
            const k = ((cy * SUP + sy) * bw + cx * SUP + sx) * 4;
            const al = data[k + 3]! / 255;
            const lum = (0.299 * data[k]! + 0.587 * data[k + 1]! + 0.114 * data[k + 2]!) / 255;
            sum += al * (1 - lum);
          }
        return sum / (SUP * SUP);
      };
      for (let y = 0; y < rows; y++) {
        const t = Math.min(1, Math.max(0, ((y + 0.5) * ch - fy) / fh));
        for (let x = 0; x < cols; x++) {
          const i = y * cols + x;
          const v = px ? ink(px, x, y) : 0;
          const hx = (x + 0.5) * cw;
          const hy = (y + 0.5) * ch;
          if (v > 0.035) {
            next.r[i] = st.maxR * (0.28 + 0.72 * Math.sqrt(v));
            next.a[i] = 1;
            for (let c = 0; c < 3; c++) next.rgb[i * 3 + c] = top[c]! + (bottom[c]! - top[c]!) * t;
            continue;
          }
          const b = bk ? ink(bk, x, y) : 0;
          if (b > 0.05) {
            next.r[i] = st.maxR * (0.25 + 0.5 * Math.sqrt(b));
            next.a[i] = 0.28;
            for (let c = 0; c < 3; c++) next.rgb[i * 3 + c] = top[c]! + (bottom[c]! - top[c]!) * t;
            continue;
          }
          // Paper: faint everywhere in the frame, fading out into the spill.
          const ox = Math.max(SPILL - hx, 0, hx - (W - SPILL)) / SPILL;
          const oy = Math.max(SPILL - hy, 0, hy - (H - SPILL)) / SPILL;
          const out = Math.min(1, Math.hypot(ox, oy));
          next.r[i] = out >= 1 ? 0 : st.maxR * 0.3;
          next.a[i] = 0.3 * (1 - out) * (1 - out);
          next.rgb[i * 3] = paper[0];
          next.rgb[i * 3 + 1] = paper[1];
          next.rgb[i * 3 + 2] = paper[2];
        }
      }

      const morph = !relayout && st.now.r.length === n && !flags.current.reduced && st.built !== "";
      if (morph) {
        const cx = W / 2;
        const cy = H / 2;
        const far = Math.hypot(cx, cy) || 1;
        st.delay = new Float32Array(n);
        for (let i = 0; i < n; i++) st.delay[i] = (Math.hypot(st.hx[i]! - cx, st.hy[i]! - cy) / far) * STAGGER;
        st.from = { r: st.now.r.slice(), a: st.now.a.slice(), rgb: st.now.rgb.slice() };
        st.to = next;
        st.now = { r: st.now.r.slice(), a: st.now.a.slice(), rgb: st.now.rgb.slice() };
        st.started = performance.now();
      } else {
        st.from = st.to = null;
        st.now = next;
      }
      st.built = `${geometryKey}|${url}|${theme}`;
      draw();
      start();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, backdrop, size, theme, gradient?.[0], gradient?.[1], accent]);

  const burst = (x: number, y: number) => {
    onBurst?.();
    if (flags.current.reduced) return;
    const st = s.current;
    const reach = Math.hypot(st.cols * CELL, st.rows * CELL) / 2 || 1;
    for (let i = 0; i < st.vx.length; i++) {
      const dx = st.hx[i]! - x;
      const dy = st.hy[i]! - y;
      const d = Math.hypot(dx, dy) || 1;
      const near = Math.max(0.25, 1 - d / reach);
      const speed = 1700 * near * (0.6 + Math.random() * 0.8);
      const ang = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.9;
      st.vx[i] = st.vx[i]! + Math.cos(ang) * speed;
      st.vy[i] = st.vy[i]! + Math.sin(ang) * speed;
    }
    start();
  };

  const local = (clientX: number, clientY: number) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top };
  };

  return (
    <div
      ref={box}
      data-slot="halftone-dots"
      role="button"
      tabIndex={0}
      aria-label={`${label}. Press to scatter the dots.`}
      data-sound="tap"
      className={cn("relative aspect-square w-full cursor-pointer touch-manipulation rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/25", className)}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        const p = local(e.clientX, e.clientY);
        burst(p.x, p.y);
      }}
      onPointerMove={(e) => {
        if (!displace || e.pointerType !== "mouse") return;
        s.current.pointer = local(e.clientX, e.clientY);
        start();
      }}
      onPointerLeave={() => {
        s.current.pointer = null;
        start();
      }}
      onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        const cv = canvas.current;
        if (cv) burst(cv.clientWidth / 2, cv.clientHeight / 2);
      }}
    >
      <canvas ref={canvas} aria-hidden className="pointer-events-none absolute block" style={{ left: -SPILL, top: -SPILL }} />
      {isValidElement(src) && (
        <div ref={glyph} aria-hidden className="pointer-events-none absolute size-0 overflow-hidden opacity-0">
          {src}
        </div>
      )}
    </div>
  );
}
