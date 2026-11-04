// Building blocks shared by every scene: footage, the two type styles from the references, the
// photographed-screen look for product inserts, grain, and the brand mark.
import React from "react";
import { AbsoluteFill, Img, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing } from "remotion";
import { LOGO_ACCENT, LOGO_BODY, LOGO_BOX } from "../../apps/web/src/components/logo-paths";
import { C, FONT, s } from "./theme";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** A generated shot, muted, with an extra slow push so cuts never feel static. */
export const Footage: React.FC<{
  src: string;
  from?: number;
  rate?: number;
  push?: [number, number];
  origin?: string;
  filter?: string;
}> = ({ src, from = 0, rate = 1, push = [1, 1.04], origin = "50% 50%", filter }) => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const scale = interpolate(f, [0, durationInFrames], push, clamp);
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: C.night }}>
      <OffthreadVideo
        src={staticFile(src)}
        muted
        startFrom={s(from)}
        playbackRate={rate}
        style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${scale})`, transformOrigin: origin, filter }}
      />
    </AbsoluteFill>
  );
};

/** Aave-style kinetic word: huge condensed white type slammed over the cut, held, hard out. */
export const Word: React.FC<{ text: string; size?: number; y?: string }> = ({ text, size, y = "50%" }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame: f, fps, config: { damping: 200, mass: 0.4 }, durationInFrames: 6 });
  const lines = text.split("\n");
  const longest = Math.max(...lines.map((l) => l.length));
  const fontSize = size ?? Math.min(250, 1750 / (longest * 0.43));
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div
        style={{
          position: "absolute",
          top: y,
          transform: `translateY(-50%) scale(${interpolate(pop, [0, 1], [1.1, 1])})`,
          fontFamily: FONT.word,
          fontWeight: 900,
          fontStretch: "62%",
          fontSize,
          lineHeight: 0.86,
          letterSpacing: "-0.012em",
          color: "#fff",
          textAlign: "center",
          textTransform: "uppercase",
          textShadow: "0 6px 40px rgba(0,0,0,.35)",
          whiteSpace: "pre",
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};

/** Grok Bot-style lower third: "Noor's agent: ● Coder" over a quieter line. */
export const LowerThird: React.FC<{ owner?: string; agent: string; line: string; shade?: number }> = ({ owner, agent, line, shade = 0.55 }) => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const o = interpolate(f, [0, 8, durationInFrames - 8, durationInFrames], [0, 1, 1, 0], clamp);
  const y = interpolate(f, [0, 10], [10, 0], { ...clamp, easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ opacity: o, background: `radial-gradient(ellipse 1150px 360px at 0% 100%, rgba(5,7,13,${shade}), transparent 72%)` }} />
      <div style={{ position: "absolute", left: 96, bottom: 92, opacity: o, transform: `translateY(${y}px)`, fontFamily: FONT.sans, color: "#fff", textShadow: "0 1px 18px rgba(0,0,0,.55)" }}>
        <div style={{ fontSize: 27, fontWeight: 500, letterSpacing: "-0.01em", display: "flex", alignItems: "center", gap: 10 }}>
          {owner ? <span>{owner}</span> : null}
          <span style={{ width: 13, height: 13, borderRadius: 7, background: C.brand, display: "inline-block", boxShadow: `0 0 14px ${C.brand}` }} />
          <span>{agent}</span>
        </div>
        <div style={{ fontSize: 22, fontWeight: 400, color: "rgba(255,255,255,.78)", marginTop: 6 }}>{line}</div>
      </div>
    </AbsoluteFill>
  );
};

/** Grok Bot's centred title line ("We recently hired a new teammate"). */
export const Title: React.FC<{ text: string }> = ({ text }) => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const o = interpolate(f, [0, 10, durationInFrames - 10, durationInFrames], [0, 1, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div style={{ opacity: o, fontFamily: FONT.sans, fontSize: 50, fontWeight: 400, letterSpacing: "-0.015em", color: "#fff", textShadow: "0 2px 30px rgba(0,0,0,.6)" }}>{text}</div>
    </AbsoluteFill>
  );
};

/** Film grain and a soft vignette over everything. */
export const Grain: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(0,0,0,.42) 100%)" }} />
      <svg width="100%" height="100%" style={{ position: "absolute", inset: 0, opacity: 0.11, mixBlendMode: "overlay" }}>
        <filter id="g">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={f % 24} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#g)" />
      </svg>
    </AbsoluteFill>
  );
};

/**
 * A product screen shot like a photographed laptop: tilted, drifting, sharp in a band and soft at the
 * edges, glowing into a blurred room behind it.
 */
export const ScreenInsert: React.FC<{
  room: string;
  children: React.ReactNode;
  tilt?: [number, number];
  light?: boolean;
  /** Draw the content this much larger (designed UI is laid out for a smaller screen). */
  zoom?: number;
}> = ({ room, children, tilt = [-15, -9], light = false, zoom = 1 }) => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const t = interpolate(f, [0, durationInFrames], [0, 1], clamp);
  const ry = interpolate(t, [0, 1], tilt);
  const sc = interpolate(t, [0, 1], [1.02, 1.1]);
  const tx = interpolate(t, [0, 1], [30, -30]);
  const layer = (blur: boolean) => (
    <div
      style={{
        position: "absolute",
        inset: 0,
        filter: blur ? "blur(7px)" : undefined,
        WebkitMaskImage: blur ? undefined : "linear-gradient(100deg, transparent 2%, #000 24%, #000 66%, transparent 94%)",
      }}
    >
      <div style={{ position: "absolute", left: 0, top: 0, width: `${100 / zoom}%`, height: `${100 / zoom}%`, transform: `scale(${zoom})`, transformOrigin: "0 0" }}>{children}</div>
    </div>
  );
  return (
    <AbsoluteFill style={{ background: C.night, overflow: "hidden" }}>
      <Img src={staticFile(room)} style={{ position: "absolute", inset: -80, width: "calc(100% + 160px)", height: "calc(100% + 160px)", objectFit: "cover", filter: "blur(36px) brightness(.38) saturate(.8)" }} />
      <AbsoluteFill style={{ perspective: 1700, alignItems: "center", justifyContent: "center" }}>
        <div
          style={{
            width: 1560,
            height: 976,
            transform: `translateX(${tx}px) rotateY(${ry}deg) rotateX(7deg) rotateZ(-1.5deg) scale(${sc})`,
            borderRadius: 22,
            padding: 14,
            background: "#0b0b0c",
            boxShadow: `0 0 0 1px rgba(255,255,255,.06), 0 40px 120px rgba(0,0,0,.6), 0 0 160px ${light ? "rgba(220,235,255,.18)" : "rgba(2,151,222,.16)"}`,
          }}
        >
          <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 10, overflow: "hidden", background: light ? "#fff" : C.bg }}>
            {layer(true)}
            {layer(false)}
            {/* Glass: a faint sheen and the room's teal cast on the panel. */}
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(115deg, rgba(255,255,255,.07) 0%, transparent 35%, transparent 70%, rgba(0,40,60,.18) 100%)" }} />
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** A crop of one of the real screen recordings, filling its box. Crop is in fractions of the source. */
export const Clip: React.FC<{ src: string; from: number; rate?: number; crop: [number, number, number, number] }> = ({ src, from, rate = 1, crop }) => {
  const [x, y, w, h] = crop;
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
      <OffthreadVideo
        src={staticFile(src)}
        muted
        startFrom={s(from)}
        playbackRate={rate}
        style={{ position: "absolute", width: `${100 / w}%`, height: `${100 / h}%`, left: `${(-x / w) * 100}%`, top: `${(-y / h) * 100}%`, objectFit: "fill" }}
      />
    </div>
  );
};

export const Mark: React.FC<{ width: number; body?: string; accent?: string }> = ({ width, body = "#fff", accent = C.brand }) => {
  const [x, y, w, h] = LOGO_BOX;
  return (
    <svg width={width} height={(width * h) / w} viewBox={`${x} ${y} ${w} ${h}`}>
      <path fill={body} d={LOGO_BODY} />
      <path fill={accent} d={LOGO_ACCENT} />
    </svg>
  );
};

/** Streaks between scenes: the shot smeared sideways at speed (Aave's whip transitions). */
export const Streaks: React.FC<{ src: string; from: number }> = ({ src, from }) => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const t = f / durationInFrames;
  const fade = interpolate(t, [0, 0.15, 0.7, 1], [0, 1, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: C.night, overflow: "hidden", opacity: fade }}>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <AbsoluteFill key={i} style={{ opacity: 0.32, transform: `translateX(${(t * 900 + i * 60) % 1800 - 600}px) scaleX(2.4) scaleY(1.15)`, filter: "blur(10px) brightness(1.4)" }}>
          <OffthreadVideo src={staticFile(src)} muted startFrom={s(from)} playbackRate={3} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        </AbsoluteFill>
      ))}
    </AbsoluteFill>
  );
};

/** Homography from a w×h rectangle onto a quad (TL, TR, BR, BL), as a CSS matrix3d. */
export const quadMatrix = (w: number, h: number, q: [number, number][]) => {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / den;
  const k = (dx1 * dy3 - dx3 * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, c = x0;
  const d = y1 - y0 + g * y1, e = y3 - y0 + k * y3, ff = y0;
  return `matrix3d(${a / w},${d / w},0,${g / w},${b / h},${e / h},0,${k / h},0,0,1,0,${c},${ff},0,1)`;
};
