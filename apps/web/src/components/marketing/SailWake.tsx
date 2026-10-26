// The landing hero's background: the wake a boat leaves on calm water, dithered in ink with the Sail
// mark's mint pennant glowing at the bow. It is a real Kelvin wake (every boat's wake opens at the same
// 19.47° half-angle, whatever its speed): two families of crests, transverse arcs across the track and
// diverging lines along its edges, meeting in a dense cusp line. Built on the dithercn engine
// (lib/dither, see .agents/skills/dithercn); the text and the terminal sit on cleared water.
import { useEffect, useState, type RefObject } from "react";
import { DitherShader } from "@/lib/dither";

const FIELD = `
// Crest phases through a point behind the bow, in cells: x along the track (behind the boat > 0),
// y across it. The crests are x = a cos(th)(1 + sin^2 th), y = a cos^2(th) sin(th); solving for th
// at y/x = r gives two crests through each point inside the wedge, so two values of a.
vec2 wakePhase(vec2 q) {
  float x = max(q.x, 1e-3);
  float r = min(abs(q.y) / x, 0.35355);
  float k = r * r;
  float root = sqrt(max(1.0 - 8.0 * k, 0.0));
  float uT = (1.0 - 2.0 * k - root) / (2.0 * (1.0 + k));
  float uD = (1.0 - 2.0 * k + root) / (2.0 * (1.0 + k));
  return vec2(x / (sqrt(1.0 - uT) * (1.0 + uT)), x / (sqrt(1.0 - uD) * (1.0 + uD)));
}

// A crest line about wakeLine cells wide, from the phase a here and one cell right (ax) and up (ay).
// Where crests crowd closer than a few cells (near the track, at the bow) they would only make
// speckle, so they fade out there.
float wakeCrest(float a, float ax, float ay, float t) {
  float v = a / wakeSpacing + t * 0.22;
  float offset = abs(fract(v + 0.5) - 0.5);
  float perCell = max(length(vec2(ax - a, ay - a)) / wakeSpacing, 1e-4);
  float d = offset / perCell;
  float line = (1.0 - smoothstep(wakeLine * 0.5 - 0.5, wakeLine * 0.5 + 0.5, d)) * (1.0 - smoothstep(0.08, 0.14, offset));
  return line * smoothstep(4.0, 8.0, 1.0 / perCell);
}

// 0 inside a rounded box (centre and half size in uv), back to 1 over wakeFeather cells outside it.
float wakeClear(vec2 uv, vec2 res, vec4 box) {
  if (box.z <= 0.0) return 1.0;
  vec2 d = abs((uv - box.xy) * res) - box.zw * res + 10.0;
  float dist = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - 10.0;
  return smoothstep(0.0, wakeFeather, dist);
}

float field(vec2 uv, vec2 res, float t) {
  // Cells are square, so (uv - bow) * res measures in cells on both axes.
  vec2 back = -vec2(cos(wakeHeading), sin(wakeHeading));
  vec2 side = vec2(-back.y, back.x);
  vec2 rel = (uv - wakeBow) * res;
  vec2 q = vec2(dot(rel, back), dot(rel, side));

  float tone = 0.0;
  if (q.x > 0.0) {
    vec2 a = wakePhase(q);
    // One cell right and one cell up on screen, in wake coordinates.
    vec2 ax = wakePhase(q + vec2(back.x, side.x));
    vec2 ay = wakePhase(q + vec2(back.y, side.y));
    float r = abs(q.y) / q.x;
    float inside = 1.0 - smoothstep(0.33, 0.3536, r);
    // Transverse arcs are low and die out behind the boat; the diverging lines carry the wake, and
    // pile up into the cusp along its edge.
    float transverse = 0.5 * wakeCrest(a.x, ax.x, ay.x, t) * exp(-q.x / (wakeLength * 0.6));
    float diverging = mix(0.6, 0.95, smoothstep(0.18, 0.34, r)) * wakeCrest(a.y, ax.y, ay.y, t);
    // Fades in just behind the bow and is flat water by 1.2 lengths back, so the far ends of the arms
    // never reach the headline's side of a wide hero.
    float settle = exp(-q.x / wakeLength) * smoothstep(4.0, 26.0, q.x) * (1.0 - smoothstep(0.7, 1.2, q.x / wakeLength));
    // The churned water down the track: patches of foam in a band that widens and thins out behind
    // the boat. The foam drifts back along the track.
    float washWidth = 2.5 + 0.08 * q.x;
    float wash = 0.6 * exp(-(q.y * q.y) / (washWidth * washWidth)) * exp(-q.x / (wakeLength * 0.32));
    wash *= smoothstep(0.38, 0.72, fbm(vec2(q.x * 0.05 - t * 0.6, q.y * 0.16)));
    tone = max(max(transverse, diverging) * inside * settle, wash);
  }

  // The bow: a soft glow where the boat is, mint in the colour field.
  float bow = exp(-dot(rel, rel) / (wakeBowSize * wakeBowSize));
  tone = max(tone, 0.85 * bow);

  tone *= wakeClear(uv, res, wakeText) * wakeClear(uv, res, wakeCard);
  // Quiet water at the top and bottom edges, so the header and the next section start clean.
  return tone * smoothstep(0.0, 0.05, uv.y) * smoothstep(1.0, 0.97, uv.y);
}
`;

// Dots near the bow take the pennant's mint (palette[2]); the rest are ink (palette[1]).
const COLOR_FIELD = `
vec4 colorField(vec2 uv, vec2 res, float t) {
  vec2 rel = (uv - wakeBow) * res;
  float bow = exp(-dot(rel, rel) / (wakeBowSize * wakeBowSize * 2.2));
  return mix(paletteColor(0.0), paletteColor(1.0), smoothstep(0.12, 0.5, bow));
}
`;

type Box = readonly [number, number, number, number];
const NO_BOX: Box = [0.5, 0.5, 0, 0];

/** An element's box inside the section, as the field reads it: centre in uv (y up) and half size, padded by `pad` CSS px. */
function useClearBox(section: RefObject<HTMLElement | null>, target: RefObject<HTMLElement | null> | undefined, pad: number): Box {
  const [box, setBox] = useState<Box>(NO_BOX);
  useEffect(() => {
    const host = section.current;
    const block = target?.current;
    if (!host || !block) return;
    const measure = () => {
      const s = host.getBoundingClientRect();
      const r = block.getBoundingClientRect();
      if (!s.width || !s.height) return;
      setBox([
        (r.left - s.left + r.width / 2) / s.width,
        1 - (r.top - s.top + r.height / 2) / s.height,
        (r.width / 2 + pad) / s.width,
        (r.height / 2 + pad) / s.height,
      ]);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    observer.observe(block);
    return () => observer.disconnect();
  }, [section, target, pad]);
  return box;
}

export function SailWake({
  section,
  text,
  card,
  bow = [0.9, 0.8],
  heading = 8,
  spacing = 16,
  length = 300,
  className,
}: {
  /** The positioned section the wake fills. */
  section: RefObject<HTMLElement | null>;
  /** The headline block: the water under it is cleared. */
  text?: RefObject<HTMLElement | null>;
  /** A second block to clear (the terminal). */
  card?: RefObject<HTMLElement | null>;
  /** Where the boat is, as fractions of the section from the top left. */
  bow?: readonly [number, number];
  /** The boat's course in degrees, counter-clockwise from due right. */
  heading?: number;
  /** Distance between crests, in cells. */
  spacing?: number;
  /** How far behind the boat the wake takes to settle, in cells. */
  length?: number;
  className?: string;
}) {
  const textBox = useClearBox(section, text, 20);
  const cardBox = useClearBox(section, card, 6);
  return (
    <DitherShader
      className={className}
      field={FIELD}
      colorField={COLOR_FIELD}
      palette={["--dither-paper", "--dither-ink", "--logo-accent-bare"]}
      stillTime={6}
      uniforms={{
        wakeBow: [bow[0], 1 - bow[1]],
        wakeHeading: (heading * Math.PI) / 180,
        wakeSpacing: spacing,
        wakeLength: length,
        wakeLine: 1.6,
        wakeBowSize: 7,
        wakeFeather: 12,
        wakeText: textBox,
        wakeCard: cardBox,
      }}
    />
  );
}
