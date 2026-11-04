// The cut. Every time is in seconds on the film's clock; words are synced to the voice-over through
// words.json (word timings from transcribing the generated lines).
import React from "react";
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile } from "remotion";
import words from "./words.json";
import { C, s } from "./theme";
import { Clip, Footage, Grain, LowerThird, ScreenInsert, Streaks, Title, Word } from "./parts";
import { CursorOpen, EndCard, MergeUI, PhoneShot, SpecUI } from "./inserts";

type Line = keyof typeof words;

// When each voice line starts.
const VO: [Line, number][] = [
  ["f01", 0.5], ["f02", 4.3], ["f03", 7.5], ["f04", 11.7], ["f05", 14.7], ["f06", 19.7],
  ["n01", 31.9], ["f07", 39.4], ["f08", 45.0], ["t01", 52.4], ["f09", 59.5], ["f10", 65.0],
  ["f11", 73.3], ["f12", 76.2], ["t02", 83.0],
];
const start = Object.fromEntries(VO) as Record<Line, number>;

/** Film time of a word in a line: the nth word starting with `w` (case-insensitive). */
const at = (line: Line, w: string, nth = 0) => {
  const hits = words[line].words.filter((x) => x.w.toLowerCase().replace(/[^a-z0-9-]/g, "").startsWith(w.toLowerCase()));
  const hit = hits[nth];
  if (!hit) throw new Error(`no "${w}" in ${line}`);
  return start[line] + hit.s;
};

export const DURATION = 88;

const Shot: React.FC<{ from: number; to: number; children: React.ReactNode }> = ({ from, to, children }) => (
  <Sequence from={s(from)} durationInFrames={s(to) - s(from)} layout="absolute-fill">
    {children}
  </Sequence>
);

// Music sits under the voices: down while anyone speaks, up in the gaps, out with the card.
const speaking = VO.map(([id, t0]) => [t0, t0 + words[id].dur] as const);
const musicVolume = (frame: number) => {
  const t = frame / 24;
  const near = speaking.some(([a, b]) => t > a - 0.25 && t < b + 0.15);
  const base = near ? 0.17 : 0.42;
  return base * interpolate(t, [0, 0.8, DURATION - 2.5, DURATION], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
};

export const NightShift: React.FC = () => {
  const words1 = {
    oneLine: at("f01", "one"),
    tab: at("f03", "tab"),
    task: at("f03", "task"),
    copy: at("f04", "copy"),
    cheap: at("f05", "cheap"),
    code: at("f06", "writing", 0),
    specs: at("f06", "writing", 1),
    goodSpecs: at("f06", "good", 0),
    goodCode: at("f06", "good", 1),
    harness: at("f06", "the"),
    computer: at("f08", "its"),
    close: at("f08", "close"),
    asks: at("f09", "asks"),
    tests: at("f10", "tests") - 67.0,
    upgrades: at("f10", "upgrades") - 67.0,
    bug: at("f10", "bug") - 67.0,
    mac: at("f11", "on"),
    cloud: at("f11", "or"),
    write: at("f12", "write"),
    wake: at("f12", "wake"),
  };
  const w = words1;
  return (
    <AbsoluteFill style={{ background: C.night }}>
      {/* ---------------------------------------------------------------- Act 1: night */}
      <Shot from={0} to={4.0}><CursorOpen /></Shot>
      <Shot from={4.0} to={7.5}><Footage src="gen/s02.mp4" from={0.6} push={[1.04, 1.12]} /></Shot>
      <Shot from={7.5} to={11.7}><Footage src="gen/s03.mp4" from={0.2} push={[1.02, 1.08]} /></Shot>
      <Shot from={11.7} to={14.7}><Footage src="gen/s04.mp4" from={0.7} push={[1.03, 1.08]} /></Shot>
      <Shot from={14.7} to={18.9}><Footage src="gen/s05.mp4" from={0} push={[1.0, 1.08]} /></Shot>
      <Shot from={18.9} to={19.9}><Streaks src="gen/s05.mp4" from={3.6} /></Shot>
      <Shot from={19.9} to={24.0}>
        <AbsoluteFill style={{ background: `radial-gradient(ellipse at 50% 120%, rgba(2,119,176,.22), ${C.night} 60%)` }} />
      </Shot>
      <Shot from={24.0} to={31.9}><Footage src="gen/s07.mp4" from={0} rate={0.62} push={[1.0, 1.06]} /></Shot>

      <Shot from={w.oneLine} to={3.6}><Word text="One line at a time." y="74%" size={120} /></Shot>
      <Shot from={w.tab} to={w.task - 0.05}><Word text="Every tab." /></Shot>
      <Shot from={w.task} to={11.65}><Word text="Every task." /></Shot>
      <Shot from={w.copy} to={14.65}><Word text="Copy-pasting." /></Shot>
      <Shot from={w.cheap - 0.1} to={start.f05 + 3.0}><Word text="Code got cheap." /></Shot>
      <Shot from={w.code} to={w.specs - 0.04}><Word text="Writing code" /></Shot>
      <Shot from={w.specs} to={w.goodSpecs - 0.04}><Word text="Writing specs." /></Shot>
      <Shot from={w.goodSpecs} to={w.goodCode - 0.04}><Word text="Good specs." /></Shot>
      <Shot from={w.goodCode} to={w.harness - 0.2}><Word text="Good code." /></Shot>
      <Shot from={w.harness} to={28.1}><Word text="The harness." /></Shot>

      {/* ---------------------------------------------------------------- Act 2: the team */}
      <Shot from={28.4} to={31.7}><Title text="We hired four new teammates last night." /></Shot>

      <Shot from={31.9} to={35.6}><Footage src="gen/s08.mp4" from={0} push={[1.02, 1.07]} /></Shot>
      <Shot from={32.4} to={35.5}><LowerThird owner="Noor's agent:" agent="Coder" line="GPT-6 Sol · Turns a spec into a pull request" /></Shot>
      <Shot from={35.6} to={39.4}><ScreenInsert room="gen/s07.jpg" zoom={1.35}><SpecUI /></ScreenInsert></Shot>

      <Shot from={39.4} to={42.8}><Footage src="gen/s09.mp4" from={0.3} push={[1.02, 1.07]} /></Shot>
      <Shot from={39.8} to={42.7}><LowerThird owner="Theo's agent:" agent="Researcher" line="Opus 5.5 · Reads the codebase before it writes a line" /></Shot>
      <Shot from={42.8} to={45.0}>
        <ScreenInsert room="gen/c2.jpg" light tilt={[14, 9]}>
          <Clip src="ui/agent-board.mp4" from={2.0} crop={[0.02, 0.1, 0.96, 0.76]} />
        </ScreenInsert>
      </Shot>

      <Shot from={45.0} to={w.close - 0.1}><Footage src="gen/s10.mp4" from={0.4} push={[1.02, 1.1]} /></Shot>
      <Shot from={w.computer} to={w.close - 0.15}><Word text="Its own computer." /></Shot>
      <Shot from={w.close - 0.1} to={49.4}><Footage src="gen/s08.mp4" from={3.2} push={[1.12, 1.16]} origin="60% 65%" /></Shot>
      <Shot from={49.4} to={52.4}>
        <ScreenInsert room="gen/s10.jpg" light>
          <Clip src="ui/database-migration.mp4" from={11.0} rate={1.5} crop={[0.15, 0.18, 0.7, 0.67]} />
        </ScreenInsert>
      </Shot>
      <Shot from={49.7} to={52.3}><LowerThird agent="Ops" line="Gemini 3.8 Flash · Works on its own computer, in the cloud" shade={0.95} /></Shot>

      <Shot from={52.4} to={56.4}><Footage src="gen/s11.mp4" from={0} push={[1.02, 1.07]} /></Shot>
      <Shot from={52.8} to={56.3}><LowerThird owner="The team's agent:" agent="Reviewer" line="Sonnet 5.5 · Reviews every PR before you do" /></Shot>
      <Shot from={56.4} to={59.5}>
        <ScreenInsert room="gen/s11.jpg" tilt={[-13, -8]}>
          <Clip src="ui/trace-waterfall.mp4" from={5.5} crop={[0.07, 0.0, 0.86, 0.72]} />
        </ScreenInsert>
      </Shot>

      {/* ---------------------------------------------------------------- Act 3: dawn */}
      <Shot from={59.5} to={62.3}><Footage src="gen/s12.mp4" from={0} push={[1.0, 1.06]} /></Shot>
      <Shot from={62.3} to={65.0}><PhoneShot askAt={w.asks - 62.3 + 0.05} /></Shot>
      <Shot from={65.0} to={67.0}><Footage src="gen/s13.mp4" from={0.6} push={[1.04, 1.1]} /></Shot>
      <Shot from={67.0} to={73.3}><ScreenInsert room="gen/s12.jpg" zoom={1.35}><MergeUI beats={[w.tests, w.upgrades, w.bug]} /></ScreenInsert></Shot>

      <Shot from={73.3} to={w.cloud}><Footage src="gen/s08.mp4" from={0.5} push={[1.25, 1.3]} origin="58% 70%" /></Shot>
      <Shot from={w.cloud} to={76.2}><Footage src="gen/s10.mp4" from={2.0} push={[1.08, 1.14]} /></Shot>
      <Shot from={76.2} to={79.4}><Footage src="gen/s14.mp4" from={0} push={[1.02, 1.08]} /></Shot>
      <Shot from={w.mac} to={w.cloud - 0.04}><Word text="On your Mac." /></Shot>
      <Shot from={w.cloud} to={76.15}><Word text="Or in the cloud." /></Shot>
      <Shot from={w.write} to={w.wake - 0.04}><Word text="Write the spec." /></Shot>
      <Shot from={w.wake} to={79.35}><Word text="Wake up to the PR." /></Shot>

      <Shot from={79.4} to={DURATION}><EndCard /></Shot>

      <Grain />

      {/* ---------------------------------------------------------------- Sound */}
      <Audio src={staticFile("gen/music.mp3")} volume={musicVolume} />
      {VO.map(([id, t0]) => (
        <Sequence key={id} from={s(t0)}>
          <Audio src={staticFile(`gen/${id}.mp3`)} volume={1} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
