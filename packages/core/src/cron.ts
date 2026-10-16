// Minimal 5-field cron (minute hour day-of-month month day-of-week) with timezone support.
// Supports: *, lists (1,2), ranges (1-5), steps (*/15, 1-30/5), names (mon, jan), and
// @hourly/@daily/@weekly/@monthly/@weekdays macros.

export interface CronSpec {
  minute: Set<number>;
  hour: Set<number>;
  dom: Set<number>;
  month: Set<number>;
  dow: Set<number>;
  domStar: boolean;
  dowStar: boolean;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

const MACROS: Record<string, string> = {
  "@hourly": "0 * * * *",
  "@daily": "0 9 * * *",
  "@weekly": "0 9 * * 1",
  "@monthly": "0 9 1 * *",
  "@weekdays": "0 9 * * 1-5",
};

function parseField(field: string, min: number, max: number, names?: string[]): Set<number> {
  const out = new Set<number>();
  const val = (s: string): number => {
    const lower = s.toLowerCase();
    if (names) {
      const idx = names.indexOf(lower);
      if (idx !== -1) return idx + min;
    }
    const n = Number(s);
    if (!Number.isInteger(n)) throw new Error(`Invalid cron value "${s}"`);
    return n;
  };
  for (const part of field.split(",")) {
    const [rangePart, stepPart] = part.split("/");
    const step = stepPart ? Number(stepPart) : 1;
    if (!Number.isInteger(step) || step < 1) throw new Error(`Invalid cron step "${part}"`);
    let lo: number;
    let hi: number;
    if (rangePart === "*") {
      lo = min;
      hi = max;
    } else if (rangePart.includes("-")) {
      const [a, b] = rangePart.split("-");
      lo = val(a);
      hi = val(b);
    } else {
      lo = val(rangePart);
      hi = stepPart ? max : lo;
    }
    if (lo < min || hi > max || lo > hi) throw new Error(`Cron value out of range "${part}"`);
    for (let v = lo; v <= hi; v += step) out.add(v);
  }
  return out;
}

export function parseCron(expr: string): CronSpec {
  const src = MACROS[expr.trim().toLowerCase()] ?? expr.trim();
  const fields = src.split(/\s+/);
  if (fields.length !== 5) throw new Error(`Cron must have 5 fields, got ${fields.length}: "${expr}"`);
  const [mi, h, dom, mo, dow] = fields;
  const dowSet = parseField(dow.replace(/\b7\b/g, "0"), 0, 6, DAYS);
  return {
    minute: parseField(mi, 0, 59),
    hour: parseField(h, 0, 23),
    dom: parseField(dom, 1, 31),
    month: parseField(mo, 1, 12, MONTHS),
    dow: dowSet,
    domStar: dom === "*",
    dowStar: dow === "*",
  };
}

export function isValidCron(expr: string): boolean {
  try {
    parseCron(expr);
    return true;
  } catch {
    return false;
  }
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function zonedParts(at: number, tz: string): ZonedParts {
  let fmt = fmtCache.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      weekday: "short",
    });
    fmtCache.set(tz, fmt);
  }
  const parts: Record<string, string> = {};
  for (const p of fmt.formatToParts(new Date(at))) parts[p.type] = p.value;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    weekday: DAYS.indexOf(parts.weekday.toLowerCase().slice(0, 3)),
  };
}

function dayMatches(spec: CronSpec, p: ZonedParts): boolean {
  const domOk = spec.dom.has(p.day);
  const dowOk = spec.dow.has(p.weekday);
  // Standard cron semantics: if both fields are restricted, either may match.
  if (spec.domStar && spec.dowStar) return true;
  if (spec.domStar) return dowOk;
  if (spec.dowStar) return domOk;
  return domOk || dowOk;
}

/** Next fire time strictly after `after` (ms epoch), evaluated in `tz`. */
export function nextCronRun(expr: string | CronSpec, after: number, tz = "UTC"): number | null {
  const spec = typeof expr === "string" ? parseCron(expr) : expr;
  const MIN = 60_000;
  let t = Math.floor(after / MIN) * MIN + MIN;
  const limit = after + 400 * 24 * 60 * MIN;
  while (t < limit) {
    const p = zonedParts(t, tz);
    if (!spec.month.has(p.month) || !dayMatches(spec, p)) {
      // jump to the next local midnight (approx: add remaining minutes of the day)
      t += ((23 - p.hour) * 60 + (60 - p.minute)) * MIN;
      continue;
    }
    if (!spec.hour.has(p.hour)) {
      t += (60 - p.minute) * MIN;
      continue;
    }
    if (!spec.minute.has(p.minute)) {
      t += MIN;
      continue;
    }
    return t;
  }
  return null;
}

/** Human-readable description for common shapes. */
export function describeCron(expr: string): string {
  const src = MACROS[expr.trim().toLowerCase()] ?? expr.trim();
  const [mi, h, dom, mo, dow] = src.split(/\s+/);
  const time = /^\d+$/.test(mi) && /^\d+$/.test(h) ? `${h.padStart(2, "0")}:${mi.padStart(2, "0")}` : null;
  if (time && dom === "*" && mo === "*" && dow === "*") return `Every day at ${time}`;
  if (time && dom === "*" && mo === "*" && dow === "1-5") return `Weekdays at ${time}`;
  if (time && dom === "*" && mo === "*" && /^\d$/.test(dow)) return `Every ${DAYS[Number(dow) % 7]} at ${time}`;
  if (time && /^\d+$/.test(dom) && mo === "*" && dow === "*") return `Monthly on day ${dom} at ${time}`;
  if (mi === "0" && h === "*") return "Every hour";
  const m = mi.match(/^\*\/(\d+)$/);
  if (m && h === "*") return `Every ${m[1]} minutes`;
  return src;
}
