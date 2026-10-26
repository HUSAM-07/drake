// Input Dissolve (Kobra): a field that carries its value away once it is spent. A pill input with
// a round arrow button; on submit (the button or Enter) the typed text is drawn to a canvas,
// broken into particles that drift up, swell and fade in a left-to-right sweep, while the field
// clears at once, ready for the next value. An empty submit shakes the field and flashes its
// hairline red. Under reduced motion the text simply fades out in place. Accepts native <form>
// props; `onValueSubmit` receives each spent value.
import { useEffect, useId, useRef, useState, type FormEvent, type FormHTMLAttributes, type InputHTMLAttributes } from "react";
import { useAnimate } from "motion/react";
import { ArrowRight } from "@/components/icons-kobra";
import { cn, useReducedMotion } from "./_shared";
import { Button } from "./button";

export interface InputDissolveProps extends Omit<FormHTMLAttributes<HTMLFormElement>, "onSubmit"> {
  onValueSubmit?: (value: string) => void;
  placeholder?: string;
  /** The field's accessible name (visually hidden). */
  label?: string;
  submitLabel?: string;
  defaultValue?: string;
  disabled?: boolean;
  inputProps?: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange">;
}

interface Particle {
  x: number;
  y: number;
  a: number;
  delay: number;
  vx: number;
  vy: number;
  wobble: number;
}

const SWEEP = 380; // ms for the dissolve to travel across the text
const LIFE = 720; // ms each particle lives once released

export function InputDissolve({
  onValueSubmit,
  placeholder = "Type something",
  label = "Value",
  submitLabel = "Send",
  defaultValue = "",
  disabled,
  inputProps,
  className,
  ...props
}: InputDissolveProps) {
  const id = useId();
  const reduced = useReducedMotion();
  const [scope, animate] = useAnimate<HTMLFormElement>();
  const inputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frame = useRef(0);
  const [value, setValue] = useState(defaultValue);
  const [dissolving, setDissolving] = useState(false);
  const [rejected, setRejected] = useState(false);
  const [announce, setAnnounce] = useState("");

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function dissolve(text: string) {
    const input = inputRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d", { willReadFrequently: true });
    if (!input || !canvas || !ctx) return;
    cancelAnimationFrame(frame.current);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const W = canvas.width;
    const H = canvas.height;

    // Draw the text exactly where the input shows it, clipped to its text box.
    const cs = getComputedStyle(input);
    const padL = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
    const padR = parseFloat(cs.paddingRight) + parseFloat(cs.borderRightWidth);
    const rtl = input.matches(":dir(rtl)");
    // The canvas overhangs the field (room for the drift); place the text relative to it.
    const ox = input.offsetLeft - canvas.offsetLeft;
    const oy = input.offsetTop - canvas.offsetTop;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox + padL, oy, input.offsetWidth - padL - padR, input.offsetHeight);
    ctx.clip();
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    ctx.fillStyle = cs.color;
    ctx.textBaseline = "middle";
    ctx.textAlign = rtl ? "right" : "left";
    const x = rtl ? ox + input.offsetWidth - padR + input.scrollLeft : ox + padL - input.scrollLeft;
    ctx.fillText(text, x, oy + input.offsetHeight / 2);
    ctx.restore();
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    const color = cs.color;
    setDissolving(true);

    if (reduced) {
      // Fade the drawn text out where it stands.
      const snapshot = ctx.getImageData(0, 0, W, H);
      const start = performance.now();
      const tick = (now: number) => {
        const p = Math.min((now - start) / 300, 1);
        ctx.putImageData(snapshot, 0, 0);
        if (p < 1) {
          // putImageData ignores globalAlpha, so fade the canvas itself.
          canvas.style.opacity = String(1 - p);
          frame.current = requestAnimationFrame(tick);
        } else {
          ctx.clearRect(0, 0, W, H);
          canvas.style.opacity = "";
          setDissolving(false);
        }
      };
      frame.current = requestAnimationFrame(tick);
      return;
    }

    // Sample the glyph pixels into particles.
    const data = ctx.getImageData(0, 0, W, H).data;
    const step = Math.max(1, Math.round(dpr));
    const parts: Particle[] = [];
    let minX = Infinity;
    let maxX = -Infinity;
    for (let y = 0; y < H; y += step) {
      for (let px = 0; px < W; px += step) {
        const a = data[(y * W + px) * 4 + 3];
        if (a > 48) {
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          parts.push({ x: px, y, a: a / 255, delay: 0, vx: 0, vy: 0, wobble: Math.random() * Math.PI * 2 });
        }
      }
    }
    const span = Math.max(maxX - minX, 1);
    for (const p of parts) {
      const along = rtl ? (maxX - p.x) / span : (p.x - minX) / span;
      p.delay = along * SWEEP + Math.random() * 90;
      p.vx = (Math.random() - 0.35) * 18 * dpr;
      p.vy = -(10 + Math.random() * 26) * dpr;
    }
    const start = performance.now();
    const total = SWEEP + 90 + LIFE;
    const tick = (now: number) => {
      const t = now - start;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = color;
      for (const p of parts) {
        const local = (t - p.delay) / LIFE;
        if (local <= 0) {
          ctx.globalAlpha = p.a;
          ctx.fillRect(p.x, p.y, step, step);
          continue;
        }
        if (local >= 1) continue;
        const e = 1 - Math.pow(1 - local, 3); // ease-out
        const size = step * (1 + local * 1.4);
        const dx = p.vx * e + Math.sin(p.wobble + local * 6) * 2 * dpr * local;
        const dy = p.vy * e;
        ctx.globalAlpha = p.a * Math.pow(1 - local, 1.6);
        ctx.fillRect(p.x + dx, p.y + dy, size, size);
      }
      ctx.globalAlpha = 1;
      if (t < total) frame.current = requestAnimationFrame(tick);
      else {
        ctx.clearRect(0, 0, W, H);
        setDissolving(false);
      }
    };
    frame.current = requestAnimationFrame(tick);
  }

  function reject() {
    setRejected(true);
    setAnnounce("Type something first.");
    window.setTimeout(() => setRejected(false), 700);
    if (!reduced && scope.current) animate(scope.current, { x: [0, -7, 6, -4, 3, -1, 0] }, { duration: 0.4, ease: "easeOut" });
    inputRef.current?.focus();
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (disabled) return;
    const text = value.trim();
    if (!text) return reject();
    dissolve(value);
    setValue("");
    setAnnounce(`Sent: ${text}`);
    onValueSubmit?.(text);
    inputRef.current?.focus();
  }

  return (
    <form
      ref={scope}
      noValidate
      data-slot="input-dissolve"
      data-dissolving={dissolving || undefined}
      onSubmit={submit}
      className={cn("relative w-full max-w-xs", className)}
      {...props}
    >
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="text"
        dir="auto"
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="send"
        placeholder={placeholder}
        disabled={disabled}
        aria-invalid={rejected || undefined}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        {...inputProps}
        className={cn(
          "h-10 w-full min-w-0 rounded-full border border-input bg-background ps-4 pe-11 text-sm text-foreground outline-none pointer-coarse:text-base",
          "transition-[border-color,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] placeholder:text-tertiary",
          "focus:border-ring focus:ring-3 focus:ring-border",
          "aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/15",
          "disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-50",
          // While the old text flies off, the placeholder waits so the two don't overlap.
          "in-data-dissolving:placeholder:text-transparent",
          inputProps?.className,
        )}
      />
      <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute -inset-x-3 -top-10 -bottom-3 select-none" style={{ width: "calc(100% + 1.5rem)", height: "calc(100% + 3.25rem)" }} />
      <Button type="submit" size="icon-sm" disabled={disabled} aria-label={submitLabel} className="absolute end-1 top-1" data-sound="swoosh">
        <ArrowRight weight="bold" className="rtl:-scale-x-100" />
      </Button>
      <span className="sr-only" aria-live="polite">
        {announce}
      </span>
    </form>
  );
}
