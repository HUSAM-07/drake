// The designed scenes: product UI built from the app's tokens (no AI-drawn UI), the phone at dawn,
// the cursor that opens the film and the end card.
import React from "react";
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing } from "remotion";
import { C, FONT, FPS } from "./theme";
import { Mark, quadMatrix } from "./parts";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const sec = () => useCurrentFrame() / FPS;

const Dot: React.FC<{ state: "run" | "done" | "wait" | "flare"; size?: number }> = ({ state, size = 16 }) => {
  const f = useCurrentFrame();
  if (state === "done")
    return (
      <svg width={size} height={size} viewBox="0 0 16 16">
        <circle cx="8" cy="8" r="8" fill={C.success} />
        <path d="M4.6 8.3l2.2 2.2 4.6-4.8" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  if (state === "run")
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" style={{ transform: `rotate(${f * 18}deg)` }}>
        <circle cx="8" cy="8" r="6" stroke="rgba(2,151,222,.25)" strokeWidth="2.2" fill="none" />
        <path d="M8 2a6 6 0 0 1 6 6" stroke={C.brand} strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </svg>
    );
  const color = state === "flare" ? C.flare : C.fg4;
  return <span style={{ width: size * 0.6, height: size * 0.6, margin: size * 0.2, borderRadius: size, background: color, display: "inline-block" }} />;
};

const Chrome: React.FC<{ crumb: string; agent: string; model: string; children: React.ReactNode }> = ({ crumb, agent, model, children }) => (
  <div style={{ position: "absolute", inset: 0, background: C.bg, fontFamily: FONT.sans, color: C.fg }}>
    <div style={{ height: 64, display: "flex", alignItems: "center", gap: 18, padding: "0 26px", borderBottom: `1px solid ${C.line}` }}>
      <div style={{ display: "flex", gap: 9 }}>
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
          <span key={c} style={{ width: 13, height: 13, borderRadius: 7, background: c, opacity: 0.85 }} />
        ))}
      </div>
      <Mark width={26} />
      <span style={{ fontSize: 19, color: C.fg3 }}>{crumb}</span>
      <div style={{ flex: 1 }} />
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 14px", borderRadius: 999, background: C.muted, border: `1px solid ${C.line}`, fontSize: 17 }}>
        <Dot state="run" size={15} />
        <span style={{ fontWeight: 500 }}>{agent}</span>
        <span style={{ color: C.fg3 }}>{model}</span>
      </div>
    </div>
    {children}
  </div>
);

/** Spec → plan → pull request, in four seconds. */
export const SpecUI: React.FC = () => {
  const t = sec();
  const { fps } = useVideoConfig();
  const f = useCurrentFrame();
  const steps = ["Read checkout/ and pricing/", "Write the PricingTable component", "Wire seats to Stripe prices", "14 new tests, checkout e2e", "Open the pull request"];
  const doneAt = (i: number) => 0.35 + i * 0.42;
  const pr = spring({ frame: f - Math.round(2.45 * fps), fps, config: { damping: 18, mass: 0.6 } });
  const spec = [
    ["h", "## Goal"],
    ["p", "Three plans: Free, Pro and Team. A monthly / yearly toggle."],
    ["h", "## Acceptance"],
    ["p", "- Yearly shows two months free"],
    ["p", "- Seat price updates as you type"],
    ["p", "- Coupon codes apply to seats"],
    ["h", "## Out of scope"],
    ["p", "- The enterprise contact form"],
  ];
  return (
    <Chrome crumb="pricing-v2 / spec.md" agent="Coder" model="GPT-6 Sol">
      <div style={{ position: "absolute", top: 64, left: 0, right: 0, bottom: 0, display: "flex" }}>
        <div style={{ flex: 1.25, padding: "44px 52px", borderRight: `1px solid ${C.line}` }}>
          <div style={{ fontSize: 46, fontWeight: 500, letterSpacing: "-0.025em", marginBottom: 26 }}>Pricing page v2</div>
          {spec.map(([k, line], i) => (
            <div key={i} style={{ fontFamily: FONT.mono, fontSize: 23, lineHeight: 1.75, color: k === "h" ? C.fg : C.fg2, marginTop: k === "h" && i > 0 ? 14 : 0 }}>
              {line}
            </div>
          ))}
        </div>
        <div style={{ flex: 1, padding: "44px 40px", position: "relative", background: C.card }}>
          <div style={{ fontSize: 17, color: C.fg3, marginBottom: 18 }}>Plan</div>
          {steps.map((st, i) => {
            const state = t >= doneAt(i) ? "done" : t >= doneAt(i) - 0.42 ? "run" : "wait";
            return (
              <div key={st} style={{ display: "flex", alignItems: "center", gap: 16, padding: "15px 0", borderBottom: `1px solid ${C.lineFaint}`, fontSize: 23, color: state === "wait" ? C.fg3 : C.fg }}>
                <Dot state={state} size={20} />
                {st}
              </div>
            );
          })}
          <div
            style={{
              position: "absolute",
              left: 40,
              right: 40,
              bottom: 40,
              padding: "22px 24px",
              borderRadius: 14,
              background: C.elevated,
              border: `1px solid ${C.line}`,
              opacity: pr,
              transform: `translateY(${interpolate(pr, [0, 1], [40, 0])}px)`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 24, fontWeight: 500 }}>
              <Dot state="done" size={22} /> Pull request #128 opened
            </div>
            <div style={{ fontFamily: FONT.mono, fontSize: 19, color: C.fg2, marginTop: 10 }}>feat: pricing page v2</div>
            <div style={{ fontSize: 18, color: C.fg3, marginTop: 8 }}>
              <span style={{ color: C.successText }}>+412</span> <span style={{ color: "#e0667f" }}>−88</span> · 14 files · 3 checks passing
            </div>
          </div>
        </div>
      </div>
    </Chrome>
  );
};

/** After the merge: it keeps the code running. Rows land on the voice-over's beats. */
export const MergeUI: React.FC<{ beats: number[] }> = ({ beats }) => {
  const t = sec();
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const merged = t > 0.45;
  const rows: { at: number; dot: "run" | "done" | "flare"; title: string; detail: string; time: string }[] = [
    { at: 0.6, dot: "run", title: "Coder is watching main", detail: "Deploys, checks and new issues come to it first", time: "now" },
    { at: beats[0], dot: "done", title: "Tests", detail: "214 passed on main · nightly run", time: "11:40 PM" },
    { at: beats[1], dot: "done", title: "Upgrade stripe-node 14.2 → 14.3", detail: "PR #131 opened · changelog read · tests pass", time: "1:15 AM" },
    { at: beats[2], dot: "run", title: "TypeError in checkout", detail: "Sentry · reproduced on its computer · fix in progress", time: "3:02 AM" },
  ];
  return (
    <Chrome crumb="pricing-v2 / pull request #128" agent="Coder" model="GPT-6 Sol">
      <div style={{ position: "absolute", top: 64, left: 0, right: 0, bottom: 0, padding: "32px 56px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ fontSize: 44, fontWeight: 500, letterSpacing: "-0.025em" }}>feat: pricing page v2</div>
          <span style={{ fontSize: 40, color: C.fg4 }}>#128</span>
          <div style={{ flex: 1 }} />
          <div
            style={{
              padding: "14px 30px",
              borderRadius: 12,
              fontSize: 24,
              fontWeight: 500,
              color: "#fff",
              background: merged ? C.success : C.brand,
              transform: `scale(${merged ? 1 : interpolate(f, [0, 4, 8], [1, 0.94, 1], clamp)})`,
              display: "flex",
              alignItems: "center",
              gap: 12,
            }}
          >
            {merged ? <>Merged <span>✓</span></> : "Merge"}
          </div>
        </div>
        <div style={{ fontSize: 21, color: C.fg3, marginTop: 14 }}>Reviewer (Sonnet 5.5) approved · 3 of 3 checks passed · merged into main</div>
        <div style={{ marginTop: 28, borderRadius: 16, background: C.card, border: `1px solid ${C.line}`, overflow: "hidden" }}>
          {rows.map((r, i) => {
            const p = spring({ frame: f - Math.round(r.at * fps), fps, config: { damping: 20, mass: 0.5 } });
            return (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 20, padding: "24px 30px", borderTop: i ? `1px solid ${C.line}` : undefined, opacity: p, transform: `translateY(${interpolate(p, [0, 1], [16, 0])}px)` }}>
                <Dot state={r.dot} size={24} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 25, fontWeight: 500 }}>{r.title}</div>
                  <div style={{ fontSize: 19, color: C.fg3, marginTop: 4 }}>{r.detail}</div>
                </div>
                <div style={{ fontFamily: FONT.mono, fontSize: 18, color: C.fg4 }}>{r.time}</div>
              </div>
            );
          })}
        </div>
      </div>
    </Chrome>
  );
};

// The phone's screen in s12b.jpg (2752×1536), measured, mapped to a 1920×1080 cover fit.
const PHONE_SRC: [number, number][] = [[1420, 888], [1840, 940], [1340, 1270], [835, 1160]];
const fit = Math.max(1920 / 2752, 1080 / 1536);
const PHONE = PHONE_SRC.map(([x, y]) => [x * fit - (2752 * fit - 1920) / 2, y * fit - (1536 * fit - 1080) / 2] as [number, number]);

/** The flare: the only orange in the film, on the phone at dawn. */
export const PhoneShot: React.FC<{ askAt: number }> = ({ askAt }) => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const push = interpolate(f, [0, durationInFrames], [1.25, 1.7], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const n = spring({ frame: f - Math.round(askAt * fps), fps, config: { damping: 16, mass: 0.7 } });
  const glow = interpolate(n, [0, 1], [0, 1]);
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: C.night }}>
      <AbsoluteFill style={{ transform: `scale(${push})`, transformOrigin: "50% 68%" }}>
        <Img src={staticFile("gen/s12b.jpg")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        {/* Screen space: 390×844 points, pinned onto the photographed glass. */}
        <div style={{ position: "absolute", left: 0, top: 0, width: 390, height: 844, transformOrigin: "0 0", transform: quadMatrix(390, 844, PHONE) }}>
          <div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, rgba(5,7,13,${0.55 * glow}) 0%, rgba(5,7,13,${0.2 * glow}) 60%, transparent 100%)` }} />
          <div
            style={{
              position: "absolute",
              left: 22,
              right: 22,
              top: 300,
              padding: "26px 24px 30px",
              borderRadius: 40,
              background: "rgba(28,28,30,.95)",
              fontFamily: FONT.sans,
              color: "#fff",
              opacity: n,
              transform: `translateY(${interpolate(n, [0, 1], [-80, 0])}px)`,
              boxShadow: `0 0 70px rgba(255,94,31,${0.6 * glow})`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{ position: "relative", width: 84, height: 84, borderRadius: 20, background: C.night, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Mark width={56} />
                <span style={{ position: "absolute", right: -4, top: -4, width: 18, height: 18, borderRadius: 9, background: C.flare, border: "3px solid rgba(28,28,30,1)" }} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", fontSize: 22, color: "rgba(255,255,255,.6)" }}>
                  <span style={{ flex: 1 }}>shipwith</span>
                  <span>now</span>
                </div>
                <div style={{ fontSize: 37, fontWeight: 600, marginTop: 2, whiteSpace: "nowrap", letterSpacing: "-0.01em" }}>Coder needs you</div>
              </div>
            </div>
            <div style={{ fontSize: 34, lineHeight: 1.25, color: "rgba(255,255,255,.92)", marginTop: 16 }}>PR #128 is ready. Merge it?</div>
          </div>
        </div>
        {/* The glass: the photo's own reflections laid back over the banner. */}
        <Img
          src={staticFile("gen/s12b.jpg")}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", mixBlendMode: "screen", opacity: 0.28, clipPath: `polygon(${PHONE.map(([x, y]) => `${x}px ${y}px`).join(",")})` }}
        />
      </AbsoluteFill>
      {/* Dawn spill on the desk once it lands. */}
      <AbsoluteFill style={{ background: `radial-gradient(ellipse at 52% 66%, rgba(255,94,31,${0.16 * glow}) 0%, transparent 45%)`, mixBlendMode: "screen" }} />
    </AbsoluteFill>
  );
};

/** "Software used to be written one line at a time." */
export const CursorOpen: React.FC = () => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const code = "const total = items.reduce((sum, item) => sum + item.price, 0);";
  const n = Math.max(0, Math.floor((f - 12) / 1.4));
  const blink = Math.floor(f / 12) % 2 === 0 || n < code.length;
  const o = interpolate(f, [0, 10, durationInFrames - 10, durationInFrames], [0, 1, 1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: C.night, alignItems: "center", justifyContent: "center", opacity: o }}>
      <div style={{ width: 1760, fontFamily: FONT.mono, fontSize: 48, color: C.fg2, display: "flex", alignItems: "center" }}>
        <span style={{ color: C.fg4, marginRight: 34 }}>1</span>
        <span>{code.slice(0, n)}</span>
        <span style={{ width: 24, height: 56, background: blink ? C.fg : "transparent", marginLeft: 3, display: "inline-block" }} />
      </div>
    </AbsoluteFill>
  );
};

/** Night sky, the blue rising, the flare breaking under it, the mark. */
export const EndCard: React.FC = () => {
  const f = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = f / fps;
  const rise = interpolate(t, [0, 2.6], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const flare = interpolate(t, [0.6, 2.4], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) });
  const logo = spring({ frame: f - Math.round(1.1 * fps), fps, config: { damping: 200 } });
  const lines = spring({ frame: f - Math.round(2.1 * fps), fps, config: { damping: 200 } });
  const out = interpolate(f, [durationInFrames - 20, durationInFrames], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ background: C.night, opacity: out }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 120% ${20 + rise * 55}% at 50% 100%, rgba(2,151,222,${0.95 * rise}) 0%, rgba(2,119,176,${0.45 * rise}) 38%, transparent 72%)` }} />
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "79%",
          width: `${flare * 110}%`,
          height: 3,
          transform: "translateX(-50%)",
          background: `linear-gradient(90deg, transparent, ${C.flare} 30%, #ffb37a 50%, ${C.flare} 70%, transparent)`,
          boxShadow: `0 0 40px 10px rgba(255,94,31,${0.55 * flare})`,
          opacity: flare,
        }}
      />
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 60% 18% at 50% 80%, rgba(255,94,31,${0.35 * flare}) 0%, transparent 70%)` }} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", marginTop: -90 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 30, opacity: logo, transform: `translateY(${interpolate(logo, [0, 1], [24, 0])}px)` }}>
          <Mark width={124} />
          <span style={{ fontFamily: FONT.brand, fontSize: 132, color: "#fff", letterSpacing: "-0.02em", lineHeight: 1 }}>shipwith</span>
        </div>
        <div style={{ opacity: lines, transform: `translateY(${interpolate(lines, [0, 1], [14, 0])}px)`, textAlign: "center", marginTop: 40 }}>
          <div style={{ fontFamily: FONT.sans, fontSize: 38, fontWeight: 500, letterSpacing: "-0.02em", color: "#fff" }}>Write the spec. Wake up to the PR.</div>
          <div style={{ fontFamily: FONT.mono, fontSize: 24, color: "rgba(255,255,255,.72)", marginTop: 18 }}>Mac app or cloud · app.shipwith.si</div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
