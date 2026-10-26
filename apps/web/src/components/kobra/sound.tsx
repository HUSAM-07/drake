// Sound (Kobra): the short cue a control answers a press with, synthesised on the fly with the
// Web Audio API (no audio files). SoundProvider listens, in the capture phase, for pointer presses
// and Enter/Space on anything inside it that names a cue with data-sound="…", and plays it when
// sound is enabled. Cues: tap, select (pitched by data-sound-index), destructive, toggleOn/Off
// (rising / falling), open / close / swoosh, tick, sliderTick (the quietest), key (pitched by
// position), success / error / warning (two-note phrases), copy, notification, chirp, command and
// blocked (what a disabled control answers with). The AudioContext is made lazily on the first
// gesture, and nothing plays while `enabled` is false. useSound() returns `play(cue)` for code
// that wants a cue without a press (a toast arriving, a task finishing). SoundToggle is the
// speaker button that flips it.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { SpeakerHigh, SpeakerX } from "@/components/icons-kobra";
import { cn, type SoundCue } from "./_shared";

export type { SoundCue };

/* ------------------------------------------------------------------ synthesis */

type Wave = OscillatorType | "noise";
interface Voice {
  wave: Wave;
  /** Start frequency (Hz); for noise, the band-pass centre. */
  from: number;
  /** End frequency, for a glide. */
  to?: number;
  attack: number;
  decay: number;
  gain: number;
  delay?: number;
  filter?: { type: BiquadFilterType; freq: number; q?: number };
}

/** Each cue as one or more voices. Short, soft and mostly sine/triangle, so they sit under the UI. */
const CUES: Record<SoundCue, Voice[]> = {
  tap: [{ wave: "sine", from: 1250, to: 1100, attack: 0, decay: 0.018, gain: 0.18 }],
  select: [{ wave: "triangle", from: 880, to: 760, attack: 0.001, decay: 0.05, gain: 0.22 }],
  destructive: [
    { wave: "triangle", from: 290, to: 160, attack: 0.002, decay: 0.12, gain: 0.3, filter: { type: "lowpass", freq: 1400 } },
    { wave: "noise", from: 650, attack: 0, decay: 0.05, gain: 0.06, filter: { type: "bandpass", freq: 650, q: 1.2 } },
  ],
  toggleOn: [{ wave: "sine", from: 500, to: 860, attack: 0.002, decay: 0.08, gain: 0.26 }],
  toggleOff: [{ wave: "sine", from: 760, to: 410, attack: 0.002, decay: 0.08, gain: 0.24 }],
  open: [{ wave: "triangle", from: 330, to: 640, attack: 0.006, decay: 0.13, gain: 0.22, filter: { type: "lowpass", freq: 2500 } }],
  close: [{ wave: "triangle", from: 580, to: 300, attack: 0.004, decay: 0.11, gain: 0.2, filter: { type: "lowpass", freq: 2200 } }],
  swoosh: [{ wave: "sine", from: 320, to: 1900, attack: 0.01, decay: 0.14, gain: 0.11 }],
  tick: [{ wave: "square", from: 1400, attack: 0, decay: 0.012, gain: 0.08, filter: { type: "lowpass", freq: 3000 } }],
  sliderTick: [
    { wave: "noise", from: 3000, attack: 0, decay: 0.016, gain: 0.12, filter: { type: "bandpass", freq: 3000, q: 4 } },
    { wave: "sine", from: 720, attack: 0, decay: 0.01, gain: 0.05 },
  ],
  key: [
    { wave: "sine", from: 980, to: 900, attack: 0.001, decay: 0.028, gain: 0.13 },
    { wave: "noise", from: 3200, attack: 0, decay: 0.01, gain: 0.03, filter: { type: "bandpass", freq: 3200, q: 2 } },
  ],
  success: [
    { wave: "triangle", from: 784, attack: 0.004, decay: 0.16, gain: 0.2 },
    { wave: "triangle", from: 1175, attack: 0.004, decay: 0.22, gain: 0.17, delay: 0.08 },
  ],
  error: [
    { wave: "triangle", from: 311, attack: 0.003, decay: 0.13, gain: 0.24, filter: { type: "lowpass", freq: 1200 } },
    { wave: "triangle", from: 233, attack: 0.003, decay: 0.2, gain: 0.22, delay: 0.09, filter: { type: "lowpass", freq: 1000 } },
  ],
  warning: [
    { wave: "triangle", from: 622, attack: 0.003, decay: 0.13, gain: 0.19, filter: { type: "lowpass", freq: 2800 } },
    { wave: "triangle", from: 622, attack: 0.003, decay: 0.17, gain: 0.16, delay: 0.09, filter: { type: "lowpass", freq: 2800 } },
  ],
  copy: [
    { wave: "sine", from: 1200, attack: 0, decay: 0.016, gain: 0.15 },
    { wave: "sine", from: 1420, attack: 0, decay: 0.016, gain: 0.13, delay: 0.04 },
  ],
  notification: [
    { wave: "triangle", from: 523, attack: 0.008, decay: 0.32, gain: 0.13 },
    { wave: "triangle", from: 784, attack: 0.008, decay: 0.28, gain: 0.11, delay: 0.12 },
  ],
  chirp: [{ wave: "sine", from: 1200, to: 1520, attack: 0, decay: 0.03, gain: 0.08 }],
  command: [
    { wave: "triangle", from: 1046, to: 784, attack: 0.001, decay: 0.075, gain: 0.18 },
    { wave: "sine", from: 1568, attack: 0.001, decay: 0.045, gain: 0.05, delay: 0.018 },
  ],
  blocked: [{ wave: "sine", from: 180, attack: 0.004, decay: 0.06, gain: 0.16, filter: { type: "lowpass", freq: 700 } }],
};

/** Random detune per cue (cents), so a run of the same press doesn't sound mechanical. */
const JITTER: Partial<Record<SoundCue, number>> = { tap: 26, select: 20, tick: 18, key: 18, chirp: 24, blocked: 30, toggleOn: 12, toggleOff: 12 };

export const SOUND_CUES = Object.keys(CUES) as SoundCue[];

let noiseBuffer: AudioBuffer | null = null;
function noise(ctx: AudioContext) {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const length = Math.round(ctx.sampleRate * 0.25);
  noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return noiseBuffer;
}

function synth(ctx: AudioContext, out: AudioNode, cue: SoundCue, detune = 0, velocity = 1) {
  const cents = detune + (Math.random() * 2 - 1) * (JITTER[cue] ?? 6);
  const ratio = Math.pow(2, cents / 1200);
  const now = ctx.currentTime + 0.005;
  for (const v of CUES[cue]) {
    const start = now + (v.delay ?? 0);
    const end = start + v.attack + v.decay;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(v.gain * velocity, start + Math.max(v.attack, 0.001));
    env.gain.exponentialRampToValueAtTime(0.0001, end);
    let node: AudioNode = env;
    if (v.filter) {
      const f = ctx.createBiquadFilter();
      f.type = v.filter.type;
      f.frequency.value = v.filter.freq * (v.wave === "noise" ? ratio : 1);
      if (v.filter.q) f.Q.value = v.filter.q;
      f.connect(env);
      node = f;
    }
    env.connect(out);
    let src: AudioScheduledSourceNode;
    if (v.wave === "noise") {
      const b = ctx.createBufferSource();
      b.buffer = noise(ctx);
      src = b;
    } else {
      const o = ctx.createOscillator();
      o.type = v.wave;
      o.frequency.setValueAtTime(v.from * ratio, start);
      if (v.to) o.frequency.exponentialRampToValueAtTime(v.to * ratio, end);
      src = o;
    }
    src.connect(node);
    src.start(start);
    src.stop(end + 0.02);
    src.onended = () => env.disconnect();
  }
}

/* ------------------------------------------------------------------ provider */

type Play = (cue: SoundCue, opts?: { detune?: number; velocity?: number }) => void;
const SoundContext = createContext<{ play: Play; enabled: boolean }>({ play: () => {}, enabled: false });

/** `play(cue)` from the nearest SoundProvider (a no-op outside one, or while sound is off). */
export function useSound(): Play {
  return useContext(SoundContext).play;
}

/** Whether the nearest SoundProvider is playing. */
export function useSoundEnabled() {
  return useContext(SoundContext).enabled;
}

const TEXT_ENTRY = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]), textarea, [contenteditable]:not([contenteditable="false"])';
const DISABLED = ':disabled, [aria-disabled="true"], [data-disabled]:not([data-disabled="false"])';

/** The cue a pressed element asks for, or null. */
function cueFor(target: Element): { cue: SoundCue; detune?: number } | null {
  const el = target.closest<HTMLElement>("[data-sound]");
  if (!el) return null;
  const named = el.dataset.sound as SoundCue;
  if (!(named in CUES)) return null;
  if (el.matches(DISABLED) || el.closest("fieldset:disabled")) return { cue: "blocked" };
  const index = Number(el.dataset.soundIndex);
  const at = Number.isFinite(index) ? Math.min(Math.max(index, 0), 9) : 0;
  if (named === "select") return { cue: "select", detune: at * 55 };
  if (named === "key") return { cue: "key", detune: at * 45 };
  return { cue: named };
}

export interface SoundProviderProps {
  /** Sound is silent until this is true. */
  enabled: boolean;
  /** Master volume, 0–1. */
  volume?: number;
  children: ReactNode;
}

export function SoundProvider({ enabled, volume = 0.5, children }: SoundProviderProps) {
  const ctxRef = useRef<AudioContext | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  /** Creates (or wakes) the AudioContext; only call from a user gesture or right after one. */
  const audio = useCallback(() => {
    if (typeof window === "undefined" || !("AudioContext" in window)) return null;
    if (!ctxRef.current) {
      const ctx = new AudioContext();
      const master = ctx.createGain();
      master.gain.value = volumeRef.current;
      master.connect(ctx.destination);
      ctxRef.current = ctx;
      masterRef.current = master;
    }
    if (ctxRef.current.state === "suspended") void ctxRef.current.resume();
    return ctxRef.current;
  }, []);

  const play = useCallback<Play>(
    (cue, opts) => {
      if (!enabledRef.current) return;
      const ctx = audio();
      if (!ctx || !masterRef.current) return;
      synth(ctx, masterRef.current, cue, opts?.detune, opts?.velocity);
    },
    [audio],
  );

  useEffect(() => {
    const master = masterRef.current;
    if (master && ctxRef.current) master.gain.setTargetAtTime(volume, ctxRef.current.currentTime, 0.02);
  }, [volume]);

  // Turning sound on answers with a swoosh (still inside the switch press's activation window).
  const was = useRef(enabled);
  useEffect(() => {
    if (enabled && !was.current) play("swoosh");
    was.current = enabled;
  }, [enabled, play]);

  useEffect(
    () => () => {
      void ctxRef.current?.close();
      ctxRef.current = null;
      masterRef.current = null;
    },
    [],
  );

  const onPointerDownCapture = (e: React.PointerEvent) => {
    if (!enabledRef.current || e.button !== 0 || !(e.target instanceof Element)) return;
    if (e.target.closest(TEXT_ENTRY)) return;
    const hit = cueFor(e.target);
    if (hit) play(hit.cue, { detune: hit.detune });
  };

  const onKeyDownCapture = (e: React.KeyboardEvent) => {
    if (!enabledRef.current || e.repeat || !(e.target instanceof Element)) return;
    if (e.key !== "Enter" && e.key !== " ") return;
    let target: Element = e.target;
    if (target.matches(TEXT_ENTRY)) {
      // A combobox input drives a listbox: Enter runs the active option, so play its cue.
      const active = e.key === "Enter" ? target.getAttribute("aria-activedescendant") : null;
      const row = active ? document.getElementById(active) : null;
      if (!row) return;
      target = row;
    }
    const hit = cueFor(target);
    if (hit) play(hit.cue, { detune: hit.detune });
  };

  const onInputCapture = (e: React.FormEvent) => {
    if (!enabledRef.current || !(e.target instanceof HTMLInputElement)) return;
    if (e.target.closest("[data-sound]")?.getAttribute("data-sound") !== "key") return;
    const deleting = ((e.nativeEvent as InputEvent).inputType ?? "").startsWith("delete");
    play("key", { detune: e.target.value.length * 45 - (deleting ? 240 : 0) });
  };

  const value = useMemo(() => ({ play, enabled }), [play, enabled]);
  return (
    <SoundContext.Provider value={value}>
      <div data-slot="sound" data-enabled={enabled || undefined} className="contents" onPointerDownCapture={onPointerDownCapture} onKeyDownCapture={onKeyDownCapture} onInputCapture={onInputCapture}>
        {children}
      </div>
    </SoundContext.Provider>
  );
}

/* ------------------------------------------------------------------ toggle */

export interface SoundToggleProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
}

/** The speaker button that turns interface sounds on and off. */
export function SoundToggle({ enabled, onEnabledChange, className, onClick, ...props }: SoundToggleProps) {
  const Glyph = enabled ? SpeakerHigh : SpeakerX;
  return (
    <button
      type="button"
      data-slot="sound-toggle"
      data-sound={enabled ? "toggleOff" : "swoosh"}
      aria-label={enabled ? "Mute interface sounds" : "Unmute interface sounds"}
      aria-pressed={enabled}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) onEnabledChange(!enabled);
      }}
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-[color,background-color,transform] duration-150 outline-none hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 active:scale-95 motion-reduce:active:scale-100",
        enabled && "text-foreground",
        className,
      )}
      {...props}
    >
      <Glyph className="size-[18px]" />
    </button>
  );
}
