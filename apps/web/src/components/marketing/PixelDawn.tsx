"use client";

// The hero as one pixel scene: night above, the brand blue rising, the sun coming up on the
// horizon and the shipwith mark (stepped sail, blue flag, hull) as a pixel ship against it, its
// reflection shimmering in the water. The pointer carries a warm light and leaves ripples behind it.
//
// It is one dither shader at one canvas pixel per cell (lib/dither): it pauses offscreen and in
// hidden tabs, and holds a still frame under reduced motion. Hover state goes to the GPU through a
// uniforms object that is mutated in place, which DitherShader reads on every frame, so moving the
// pointer never re-renders React.
import { useEffect, useRef, useState, type RefObject } from "react";
import { DitherShader, usePrefersReducedMotion } from "@/lib/dither";

const FIELD = `
float dawnBox(vec2 p, vec2 lo, vec2 hi) {
  vec2 inside = step(lo, p) * step(p, hi);
  return inside.x * inside.y;
}

// The mark in its own units (x 10..54, y 14..54, y down, as in shipwith-mark.svg), sampled on a
// 2-unit grid so it reads as pixel art. 0 empty, 1 sail or hull, 2 the flag.
float dawnMark(vec2 m) {
  m = floor(m / 2.0) * 2.0 + 1.0;
  if (dawnBox(m, vec2(20.0, 14.0), vec2(28.0, 22.0)) > 0.5) return 2.0;
  float sail = max(
    max(dawnBox(m, vec2(30.0, 14.0), vec2(34.0, 38.0)), dawnBox(m, vec2(34.0, 21.0), vec2(42.0, 38.0))),
    dawnBox(m, vec2(42.0, 29.0), vec2(48.0, 38.0)) + dawnBox(m, vec2(48.0, 31.0), vec2(50.0, 36.0)) * (1.0 - dawnBox(m, vec2(42.0, 29.0), vec2(48.0, 38.0)))
  );
  // The hull: widest at y 48, narrowing to the deck above and the keel below.
  float halfWidth = m.y < 48.0 ? mix(18.0, 22.0, (m.y - 42.0) / 6.0) : mix(22.0, 15.0, (m.y - 48.0) / 6.0);
  float hull = step(42.0, m.y) * step(m.y, 54.0) * step(abs(m.x - 32.0), halfWidth);
  return max(sail, hull);
}

// A cell (whole cells from the bottom left) to mark units. One art pixel (2 mark units) is exactly
// dawnShip.z cells, anchored on the cell grid, so the ship's edges never alias. The waterline is
// at mark y 52: the hull floats with just its keel in the water.
vec2 dawnToMark(vec2 cellXY, vec2 res, float bob) {
  vec2 origin = vec2(floor(res.x * 0.5), floor(dawnShip.y * res.y));
  vec2 art = floor((cellXY - origin) / dawnShip.z);
  return vec2(32.0 + art.x * 2.0 + 1.0, 52.0 - (art.y - bob) * 2.0 - 1.0);
}

float dawnRipples(vec2 p, float aspect, float cellSize) {
  float total = 0.0;
  vec4 r[4];
  r[0] = dawnR0; r[1] = dawnR1; r[2] = dawnR2; r[3] = dawnR3;
  for (int i = 0; i < 4; i++) {
    if (r[i].w <= 0.001) continue;
    vec2 centre = vec2((r[i].x - 0.5) * aspect, r[i].y);
    // Rings are flattened like water seen from the shore.
    float dist = length((p - centre) * vec2(1.0, 1.8));
    float ring = 1.0 - smoothstep(0.6, 2.2, abs(dist - r[i].z) / cellSize);
    total += ring * r[i].w;
  }
  return total;
}

// tone (dot density), heat (colour: 0 brand blue, 0.5 flare orange, 1 sun), kind (2 = flag) and
// how far into the ground kept clear for text the cell is.
vec4 dawnScene(vec2 uv, vec2 res, float t) {
  float aspect = res.x / res.y;
  float cellSize = 1.0 / res.y;
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y);
  float horizon = dawnShip.y;
  float sunRadius = dawnShip.w;
  vec2 cellXY = floor(uv * res);
  // The ship rises and settles by one art pixel.
  float bob = step(0.0, sin(t * 1.7));

  // Sky: the blue rising from the bottom centre, as in the CSS gradient this replaces.
  float spread = length(vec2((uv.x - 0.5) / 0.66, uv.y / 1.15));
  float sky = 0.55 * pow(1.0 - smoothstep(0.0, 1.0, spread), 1.3);
  float tone = sky;
  float heat = 0.0;

  // Stars in the night at the top: sparse cells that breathe, never flicker.
  float starSeed = hash21(floor(uv * res));
  float star = step(0.996, starSeed) * smoothstep(0.45, 0.7, uv.y) * step(-0.3, sin(t * 0.6 + starSeed * 900.0));
  tone = max(tone, star);

  vec2 sunP = vec2(p.x, p.y - horizon);
  float sunDist = length(sunP);
  float halo = exp(-sunDist * sunDist / (sunRadius * sunRadius * 2.6));
  float disc = 1.0 - smoothstep(sunRadius - cellSize, sunRadius + cellSize, sunDist);

  if (p.y >= horizon) {
    tone = max(tone, 0.85 * halo);
    tone = max(tone, disc * mix(0.85, 1.0, smoothstep(0.0, 0.35 * sunRadius, sunRadius - sunDist)));
    heat = clamp(halo * 1.15, 0.0, 1.0);
    heat = max(heat, disc);
    tone *= step(horizon, p.y);
  } else {
    // Water: the sun's path broken into drifting streaks, and the ship's reflection in it.
    float depth = horizon - p.y;
    float wobble = snoise(vec2(p.x * 7.0, depth * 34.0 - t * 0.35)) * 0.02;
    vec2 mirrored = vec2(p.x + wobble, horizon + depth * 2.2);
    float mirrorDist = length(vec2(mirrored.x, mirrored.y - horizon));
    float path = exp(-mirrored.x * mirrored.x / (sunRadius * sunRadius * 1.4)) * exp(-depth * 5.0);
    float streak = smoothstep(0.35, 0.75, 0.5 + 0.5 * sin(depth * res.y * 0.55 - t * 1.4 + snoise(vec2(p.x * 3.0, t * 0.2)) * 2.5));
    tone = 0.12 * sky / 0.55 + path * mix(0.3, 0.95, streak);
    heat = path * 0.9 + (1.0 - smoothstep(0.0, sunRadius * 1.5, mirrorDist)) * 0.3;
    // The hull's reflection: the mark seen upside down from below the waterline, a little stretched.
    float waterline = floor(horizon * res.y);
    vec2 mirroredCell = vec2(cellXY.x + floor(wobble * res.y), waterline + floor((waterline - cellXY.y) * 1.3));
    float shadow = step(0.5, dawnMark(dawnToMark(mirroredCell, res, bob)));
    tone *= 1.0 - 0.85 * shadow;
  }

  // The pointer's light, warm and soft.
  vec2 light = vec2((dawnLight.x - 0.5) * aspect, dawnLight.y);
  float lit = dawnLight.z * exp(-dot(p - light, p - light) * 26.0);
  tone += 0.3 * lit;
  heat += 0.7 * lit;

  float ripple = dawnRipples(p, aspect, cellSize);
  tone += 0.55 * ripple;
  heat += 0.45 * ripple;

  // Clear ground behind the headline and the buttons.
  // An ellipse around the content rather than a box, so its edge never shows.
  vec2 textCentre = vec2(0.5, (dawnText.y + dawnText.z) * 0.5);
  vec2 textHalf = vec2(dawnText.x * 1.15, (dawnText.z - dawnText.y) * 0.62);
  float textArea = 1.0 - smoothstep(0.7, 1.3, length((uv - textCentre) / textHalf));
  // Fewer dots there, and dimmer ones (colorField), so the copy reads cleanly.
  tone *= 1.0 - dawnText.w * textArea;

  float kind = dawnMark(dawnToMark(cellXY, res, bob));
  if (kind > 1.5) {
    return vec4(0.92, 0.0, 2.0, 0.0);
  }
  if (kind > 0.5) {
    return vec4(0.0, 0.0, 1.0, 0.0);
  }
  return vec4(clamp(tone, 0.0, 1.0), clamp(heat, 0.0, 1.0), 0.0, textArea);
}

float field(vec2 uv, vec2 res, float t) {
  return dawnScene(uv, res, t).x;
}
`;

const COLOR_FIELD = `
vec3 colorField(vec2 uv, vec2 res, float t) {
  vec4 scene = dawnScene(uv, res, t);
  // The palette's inks: brand blue at 0, the flare at 0.5, the sun at 1.
  vec3 ink = paletteColor(scene.z > 1.5 ? 0.0 : scene.y).rgb;
  return ink * (1.0 - 0.5 * scene.w);
}
`;

const PALETTE = ["--night", "--brand", "--flare", "--dawn-sun"] as const;

// Fit the scene to the hero: keep clear ground behind the content (headline, copy, buttons) and set
// the sun and the ship in the space left below it. Heights are fractions of the hero's height, the
// clear box's half-width a fraction of its width, and the ship's art pixel a whole number of cells.
const SHIP_ART_HEIGHT = 19; // art pixels from the waterline to the top of the sail
const layoutFor = (hero: DOMRect, content: DOMRect | null) => {
  const phone = hero.width < 768;
  const cell = phone ? 3 : 4;
  const horizon = phone ? 0.045 : 0.07;
  const textBottom = content ? (hero.bottom - content.bottom) / hero.height : 0.35;
  const textTop = content ? (hero.bottom - content.top) / hero.height : 0.85;
  const halfWidth = content ? content.width / 2 / hero.width : 0.34;
  // The sail tops out a little under the buttons.
  const room = Math.max(textBottom - horizon - 0.03, 0) * hero.height;
  const artPixel = Math.max(1, Math.min(Math.floor(room / SHIP_ART_HEIGHT / cell), 3));
  const sunRadius = Math.min((artPixel * cell * 17) / hero.height, 0.16);
  return {
    ship: [0, horizon, artPixel, sunRadius] as [number, number, number, number],
    // On a phone the copy spans the hero, so clearing it fully would empty the sky.
    text: [halfWidth, textBottom, textTop, phone ? 0.25 : 0.45] as [number, number, number, number],
    cell,
  };
};

type DawnUniforms = Record<string, [number, number, number] | [number, number, number, number]>;

type Ripple = { x: number; y: number; age: number; strength: number };

const RIPPLE_SPEED = 0.42; // square units per second
const RIPPLE_LIFE = 1.6; // seconds

/** Hover light and ripples, written straight into the shader's uniforms while they move. */
function usePointerWake(target: RefObject<HTMLElement | null>, uniforms: DawnUniforms, enabled: boolean) {
  useEffect(() => {
    const el = target.current;
    if (!el || !enabled) return;
    const ripples: Ripple[] = [];
    const pointer = { x: 0.5, y: 0.3, inside: false };
    const light = { x: 0.5, y: 0.3, z: 0 };
    let lastSpawn = { x: -1, y: -1 };
    let frame = 0;
    let last = 0;

    const toUv = (event: PointerEvent) => {
      const box = el.getBoundingClientRect();
      return { x: (event.clientX - box.left) / box.width, y: 1 - (event.clientY - box.top) / box.height, aspect: box.width / box.height };
    };
    const spawn = (x: number, y: number, strength: number) => {
      ripples.push({ x, y, age: 0, strength });
      if (ripples.length > 4) ripples.shift();
      lastSpawn = { x, y };
    };
    const tick = (now: number) => {
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
      last = now;
      const ease = 1 - Math.exp(-dt * 9);
      light.x += (pointer.x - light.x) * ease;
      light.y += (pointer.y - light.y) * ease;
      light.z += ((pointer.inside ? 1 : 0) - light.z) * (1 - Math.exp(-dt * 4));
      uniforms.dawnLight = [light.x, light.y, light.z];
      for (const r of ripples) r.age += dt;
      while (ripples.length && ripples[0].age > RIPPLE_LIFE) ripples.shift();
      for (let i = 0; i < 4; i++) {
        const r = ripples[i];
        uniforms[`dawnR${i}`] = r ? [r.x, r.y, r.age * RIPPLE_SPEED, r.strength * (1 - r.age / RIPPLE_LIFE) ** 2] : [0, 0, 0, 0];
      }
      // Stop once the light has faded and the water has settled.
      frame = pointer.inside || light.z > 0.01 || ripples.length ? requestAnimationFrame(tick) : 0;
      if (!frame) last = 0;
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const { x, y, aspect } = toUv(event);
      pointer.x = x;
      pointer.y = y;
      pointer.inside = true;
      const moved = Math.hypot((x - lastSpawn.x) * aspect, y - lastSpawn.y);
      if (moved > 0.09) spawn(x, y, 0.75);
      wake();
    };
    const onLeave = () => {
      pointer.inside = false;
      wake();
    };
    const onDown = (event: PointerEvent) => {
      const { x, y } = toUv(event);
      spawn(x, y, 1);
      wake();
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("pointerdown", onDown);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("pointerdown", onDown);
      cancelAnimationFrame(frame);
    };
  }, [target, uniforms, enabled]);
}

/** The pixel dawn, filling its positioned parent. `hoverTarget` is the element whose pointer it follows. */
export function PixelDawn({ hoverTarget, clearTarget }: { hoverTarget: RefObject<HTMLElement | null>; clearTarget?: RefObject<HTMLElement | null> }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  // One object for the shader's whole life: DitherShader reads it on every frame, so mutating it
  // moves the light and the ripples without a React render.
  const [uniforms] = useState<DawnUniforms>(() => ({
    dawnShip: [0, 0.07, 2, 0.15],
    dawnText: [0.34, 0.34, 0.86, 0.55],
    dawnLight: [0.5, 0.3, 0],
    dawnR0: [0, 0, 0, 0],
    dawnR1: [0, 0, 0, 0],
    dawnR2: [0, 0, 0, 0],
    dawnR3: [0, 0, 0, 0],
  }));
  // A new layout re-renders, which also redraws the held frame under reduced motion.
  const [layout, setLayout] = useState<ReturnType<typeof layoutFor> | null>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const content = clearTarget?.current ?? null;
    const observer = new ResizeObserver(() => {
      // The content's own box includes its padding: measure from its first child to its last.
      const first = content?.firstElementChild?.getBoundingClientRect();
      const last = content?.lastElementChild?.getBoundingClientRect();
      const box = content && first && last ? new DOMRect(content.getBoundingClientRect().left, first.top, content.getBoundingClientRect().width, last.bottom - first.top) : null;
      const next = layoutFor(el.getBoundingClientRect(), box);
      uniforms.dawnShip = next.ship;
      uniforms.dawnText = next.text;
      setLayout(next);
    });
    observer.observe(el);
    if (content) observer.observe(content);
    return () => observer.disconnect();
  }, [uniforms, clearTarget]);

  usePointerWake(hoverTarget, uniforms, !reducedMotion);

  return (
    <div ref={rootRef} aria-hidden className="absolute inset-0 -z-1">
      <DitherShader
        field={FIELD}
        colorField={COLOR_FIELD}
        uniforms={uniforms}
        palette={PALETTE}
        matrix="bayer4"
        cell={layout?.cell ?? 4}
        stillTime={3}
        // Until the first frame, the hero's CSS gradient underneath stands in.
        fallback={<span />}
        className="absolute inset-0"
      />
    </div>
  );
}
