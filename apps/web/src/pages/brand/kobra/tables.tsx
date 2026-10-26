// Kobra demos for /brand: see _demo.tsx. The tables group: Table, CRM Table, Grouped Table, Chart.
import { useState } from "react";
import { Segmented } from "@/components/ui";
import { Check, Minus } from "@/components/icons-kobra";
import { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/kobra/table";
import { CrmTable, type CrmColumnId, type CrmRecord, type TagTone } from "@/components/kobra/crm-table";
import { GroupedTable, GroupedTableToolbar, type GroupedTableGroup } from "@/components/kobra/grouped-table";
import { Chart, ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig, type ChartType } from "@/components/kobra/chart";
import { cn } from "@/lib/utils";
import { PEOPLE, Variant, Variants, type KobraDemo } from "./_demo";

/* ---------------------------------------------------------------------------------- table */

const LANGUAGES = [
  { name: "Python", mono: "Py", hue: "var(--chart-3)", since: 1991, ext: ".py", gc: true },
  { name: "Go", mono: "Go", hue: "var(--chart-6)", since: 2009, ext: ".go", gc: true },
  { name: "Rust", mono: "Rs", hue: "var(--chart-1)", since: 2015, ext: ".rs", gc: false },
  { name: "TypeScript", mono: "Ts", hue: "var(--chart-4)", since: 2012, ext: ".ts", gc: true },
  { name: "Zig", mono: "Zg", hue: "var(--chart-5)", since: 2016, ext: ".zig", gc: false },
];

function Monogram({ text, hue }: { text: string; hue: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-5 shrink-0 place-items-center rounded-md font-mono text-[9px] font-semibold"
      style={{ color: hue, background: `color-mix(in oklab, ${hue} 16%, transparent)` }}
    >
      {text}
    </span>
  );
}

function Gc({ on }: { on: boolean }) {
  return on ? (
    <>
      <Check weight="bold" className="size-4 text-success" />
      <span className="sr-only">Yes</span>
    </>
  ) : (
    <>
      <Minus aria-hidden="true" className="size-4 text-tertiary" />
      <span className="sr-only">No</span>
    </>
  );
}

function LanguagesTable({ rows, footer, selectable, className }: { rows: typeof LANGUAGES; footer?: boolean; selectable?: boolean; className?: string }) {
  const [picked, setPicked] = useState<string | null>(selectable ? "Go" : null);
  return (
    <Table className={cn("min-w-[26rem] table-fixed", className)}>
      {footer ? <TableCaption>Languages the build agents can run, and whether each manages memory for you.</TableCaption> : null}
      <TableHeader>
        <TableRow>
          <TableHead className="w-40">Language</TableHead>
          <TableHead>Since</TableHead>
          <TableHead>File</TableHead>
          <TableHead>GC</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.length === 0 ? (
          <TableRow className="hover:bg-transparent">
            <TableCell colSpan={4} className="h-32 text-center whitespace-normal">
              <p className="font-medium">No languages yet</p>
              <p className="mt-1 text-[13px] text-muted-foreground">Add a runtime to a project and it shows up here.</p>
            </TableCell>
          </TableRow>
        ) : (
          rows.map((l) => (
            <TableRow
              key={l.name}
              data-state={picked === l.name ? "selected" : undefined}
              onClick={selectable ? () => setPicked((p) => (p === l.name ? null : l.name)) : undefined}
              className={selectable ? "cursor-pointer" : undefined}
            >
              <TableCell>
                <span className="flex min-w-0 items-center gap-2.5">
                  <Monogram text={l.mono} hue={l.hue} />
                  <span className="truncate" title={l.name}>
                    {l.name}
                  </span>
                </span>
              </TableCell>
              <TableCell>{l.since}</TableCell>
              <TableCell mono>
                <bdi>{l.ext}</bdi>
              </TableCell>
              <TableCell>
                <Gc on={l.gc} />
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
      {footer ? (
        <TableFooter>
          <TableRow>
            <TableCell>{rows.length} languages</TableCell>
            <TableCell colSpan={2} className="text-muted-foreground">
              Oldest {Math.min(...rows.map((r) => r.since))}
            </TableCell>
            <TableCell>{rows.filter((r) => r.gc).length} with GC</TableCell>
          </TableRow>
        </TableFooter>
      ) : null}
    </Table>
  );
}

function TableDemo() {
  return (
    <Variants cols={1}>
      <Variant label="Default" className="max-w-xl">
        <LanguagesTable rows={LANGUAGES.slice(0, 3)} />
      </Variant>
      <Variant label="Selected row (tap a row) · footer · caption" className="max-w-xl">
        <LanguagesTable rows={LANGUAGES} footer selectable />
      </Variant>
      <Variant label="Empty" className="max-w-xl">
        <LanguagesTable rows={[]} />
      </Variant>
    </Variants>
  );
}

/* ------------------------------------------------------------------------------ crm table */

const TONES: Record<string, TagTone> = {
  Strategic: "red",
  Enterprise: "violet",
  "Mid-Market": "blue",
  SMB: "teal",
  Expansion: "green",
  Renewal: "amber",
  Upsell: "orange",
  "Co-Sell": "pink",
  "New Logo": "teal",
  "Churn Risk": "red",
  Pilot: "gray",
};

const p = (i: number) => ({ name: PEOPLE[i % PEOPLE.length]!.name, avatar: PEOPLE[i % PEOPLE.length]!.photo });
const COMPANIES: CrmRecord[] = [
  { id: "1", company: "Northwind Labs", tags: ["Strategic", "Expansion"], owner: p(0), openDeals: 7, pipelineValue: 612400, winProbability: 84, trend: [9, 8, 10, 7, 6, 5, 6], lastInteraction: "2026-03-12" },
  { id: "2", company: "Halcyon Health", tags: ["Enterprise", "Renewal"], owner: p(1), openDeals: 6, pipelineValue: 548900, winProbability: 27, trend: [3, 4, 4, 6, 5, 7, 8], lastInteraction: "2026-09-11" },
  { id: "3", company: "Copperleaf", tags: ["Expansion", "SMB", "Pilot", "Co-Sell"], owner: p(2), openDeals: 4, pipelineValue: 497210, winProbability: 46, trend: [5, 6, 5, 7, 8, 7, 9], lastInteraction: "2026-09-09" },
  { id: "4", company: "Lumen Analytics", tags: ["Mid-Market", "Upsell", "Expansion", "New Logo"], owner: p(3), openDeals: 3, pipelineValue: 451030, winProbability: 39, trend: [8, 7, 7, 5, 6, 4, 3], lastInteraction: "2026-06-14" },
  { id: "5", company: "Meridian Freight & Logistics Cooperative", tags: ["Enterprise", "Upsell", "Renewal", "Churn Risk"], owner: p(4), openDeals: 8, pipelineValue: 438000, winProbability: 71, trend: [4, 5, 6, 6, 7, 9, 10], lastInteraction: "2026-02-21" },
  { id: "6", company: "Brightpath", tags: ["Mid-Market", "Co-Sell"], owner: p(5), openDeals: 5, pipelineValue: 402560, winProbability: 22, trend: [6, 6, 5, 4, 4, 3, 2], lastInteraction: "2026-08-12" },
  { id: "7", company: "Orbital Foods", tags: ["Strategic", "Expansion"], owner: p(6), openDeals: 6, pipelineValue: 389900, winProbability: 63, trend: [2, 3, 5, 4, 6, 6, 7], lastInteraction: "2026-10-02" },
  { id: "8", company: "Quarry Studio", tags: ["SMB", "New Logo"], owner: p(7), openDeals: 2, pipelineValue: 128400, winProbability: 55, trend: [1, 2, 2, 3, 3, 4, 4], lastInteraction: "2026-10-19" },
  { id: "9", company: "Redwood Mobility", tags: ["Enterprise", "Renewal"], owner: p(0), openDeals: 4, pipelineValue: 356700, winProbability: 48, trend: [7, 6, 6, 6, 5, 6, 6], lastInteraction: "2026-07-30" },
  { id: "10", company: "Sable Security", tags: ["Mid-Market", "Pilot"], owner: p(2), openDeals: 1, pipelineValue: 64200, winProbability: 12, trend: [4, 3, 3, 2, 2, 1, 1], lastInteraction: "2026-05-03" },
  { id: "11", company: "Tidewater Energy", tags: ["Strategic", "Upsell", "Expansion"], owner: p(1), openDeals: 9, pipelineValue: 701350, winProbability: 91, trend: [6, 7, 8, 8, 9, 10, 12], lastInteraction: "2026-10-24" },
  { id: "12", company: "Juniper Health Partners", tags: ["SMB", "Churn Risk"], owner: { name: "Ines Moreau" }, openDeals: 0, pipelineValue: 0, winProbability: 0, trend: [3, 2, 2, 1, 1, 0, 0], lastInteraction: "2026-01-08" },
];

const PIN_OPTIONS: [CrmColumnId, string][] = [
  ["company", "Companies"],
  ["segment", "Segment & Stage"],
  ["owner", "Account Owner"],
];

function CrmDemo() {
  const [shadow, setShadow] = useState<"On" | "Off">("On");
  const [pinned, setPinned] = useState<CrmColumnId[]>(["company"]);
  const [set, setSet] = useState<"12 companies" | "4 companies" | "None">("12 companies");
  const [selected, setSelected] = useState<Set<string>>(() => new Set(["2"]));
  const [last, setLast] = useState("");
  const records = set === "None" ? [] : set === "4 companies" ? COMPANIES.slice(0, 4) : COMPANIES;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <Variant label="Shadow">
          <Segmented value={shadow} options={["On", "Off"] as const} onChange={setShadow} />
        </Variant>
        <Variant label="Companies">
          <Segmented value={set} options={["12 companies", "4 companies", "None"] as const} onChange={setSet} />
        </Variant>
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 font-mono text-[11px] tracking-wide text-tertiary uppercase">Pinned columns</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {PIN_OPTIONS.map(([id, label]) => (
              <label key={id} className="flex items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={pinned.includes(id)}
                  onChange={(e) => setPinned((p) => (e.target.checked ? [...p, id] : p.filter((x) => x !== id)))}
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <CrmTable
        records={records}
        tones={TONES}
        shadow={shadow === "On"}
        pinned={pinned}
        selected={selected}
        onSelectedChange={setSelected}
        onRecordAction={(r, a) => setLast(`${a} · ${r.company}`)}
        className="max-h-[28rem]"
      />
      <p aria-live="polite" className="font-mono text-[11px] text-tertiary">
        {selected.size} selected{last ? ` · last action: ${last}` : ""}
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- grouped table */

const a = (...i: number[]) => i.map((n) => ({ name: PEOPLE[n]!.name, avatar: PEOPLE[n]!.photo }));
const ISSUES: GroupedTableGroup[] = [
  {
    status: "in-review",
    issues: [
      { id: "i1", title: "Cache the repo tree for the last branch opened", priority: "medium", pr: { number: 1184, state: "open" }, label: { name: "Performance", color: "var(--chart-1)" }, points: 2, due: "2026-03-12", assignees: a(0, 1) },
      { id: "i2", title: "Write the copy for the GitHub connect prompt", priority: "low", pr: { number: 1179, state: "open" }, label: { name: "Design", color: "var(--chart-4)" }, points: 1, due: "2026-03-06", assignees: a(2, 3) },
      { id: "i3", title: "Larger type in the run log sheet", priority: "low", pr: { number: 1172, state: "draft" }, label: { name: "Design", color: "var(--chart-4)" }, points: 1, due: "2026-03-06", assignees: a(3, 4, 5) },
    ],
  },
  {
    status: "in-progress",
    issues: [
      { id: "i4", title: "Resolve schedule conflicts when two agents claim the same task", priority: "urgent", pr: { number: 1168, state: "open" }, label: { name: "Bug", color: "var(--destructive)" }, points: 3, due: "2026-03-06", assignees: a(1, 0) },
      { id: "i5", title: "Stream tool output into the trace while the step is still running", priority: "high", pr: { number: 1161, state: "draft" }, label: { name: "Agents", color: "var(--chart-3)" }, points: 5, due: "2026-03-18", assignees: a(6) },
      { id: "i6", title: "Retry webhooks with backoff", priority: "medium", label: { name: "Infra", color: "var(--chart-6)" }, points: 2, assignees: [] },
    ],
  },
  {
    status: "todo",
    issues: [
      { id: "i7", title: "Let people pin a model per project", priority: "medium", label: { name: "Agents", color: "var(--chart-3)" }, points: 3, due: "2026-04-02", assignees: a(7) },
      { id: "i8", title: "Empty state for the marketplace search", priority: "none", label: { name: "Design", color: "var(--chart-4)" }, points: 1, assignees: a(4) },
    ],
  },
  {
    status: "done",
    issues: [
      { id: "i9", title: "Ship the CLI login with passkeys", priority: "high", pr: { number: 1150, state: "merged" }, label: { name: "CLI", color: "var(--chart-5)" }, points: 3, due: "2026-02-27", assignees: a(5, 2) },
      { id: "i10", title: "Drop the legacy deploy route", priority: "low", pr: { number: 1147, state: "closed" }, label: { name: "Infra", color: "var(--chart-6)" }, points: 1, due: "2026-02-20", assignees: a(1) },
    ],
  },
  { status: "backlog", issues: [], defaultOpen: true },
];

function GroupedDemo() {
  const [animated, setAnimated] = useState<"On" | "Off">("On");
  const [width, setWidth] = useState(1000);
  const [added, setAdded] = useState("");
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <Variant label="Animated">
          <Segmented value={animated} options={["On", "Off"] as const} onChange={setAnimated} />
        </Variant>
        <label className="flex min-w-0 flex-1 flex-col gap-2 sm:max-w-xs">
          <span className="font-mono text-[11px] tracking-wide text-tertiary uppercase">Width · {width >= 1000 ? "full" : `${width}px`}</span>
          <input type="range" min={300} max={1000} step={10} value={width} onChange={(e) => setWidth(Number(e.target.value))} className="w-full accent-primary" />
        </label>
      </div>
      <div className="min-w-0" style={{ width: width >= 1000 ? "100%" : `min(100%, ${width}px)` }}>
        <GroupedTable
          key={animated}
          groups={ISSUES}
          animated={animated === "On"}
          toolbar={<GroupedTableToolbar />}
          onAdd={(s) => setAdded(s)}
          className="max-h-[32rem]"
        />
      </div>
      <p aria-live="polite" className="font-mono text-[11px] text-tertiary">
        {added ? `onAdd("${added}")` : "Drag the slider or the table's right edge to watch the columns fold into the rows."}
      </p>
      <Variant label="No groups">
        <div className="w-full">
          <GroupedTable groups={[]} resizable={false} />
        </div>
      </Variant>
    </div>
  );
}

/* ---------------------------------------------------------------------------------- chart */

const VISITS = [
  { month: "Jan", desktop: 186, mobile: 80 },
  { month: "Feb", desktop: 305, mobile: 200 },
  { month: "Mar", desktop: 237, mobile: 120 },
  { month: "Apr", desktop: 273, mobile: 190 },
  { month: "May", desktop: 209, mobile: 130 },
  { month: "Jun", desktop: 314, mobile: 240 },
];
const VISITS_CONFIG: ChartConfig = {
  desktop: { label: "Desktop", color: "var(--chart-3)" },
  mobile: { label: "Mobile", color: "var(--chart-6)", fill: "solid" },
};
const TYPES = ["Line", "Area", "Bar", "Pie"] as const;

function ChartDemo() {
  const [kind, setKind] = useState<(typeof TYPES)[number]>("Bar");
  const type = kind.toLowerCase() as ChartType;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <Variant label="Type">
        <Segmented value={kind} options={TYPES} onChange={setKind} />
      </Variant>
      <div className="w-full max-w-2xl min-w-0">
        <ChartContainer config={VISITS_CONFIG} data={VISITS} index="month" type={type} height={260}>
          <ChartLegend content={<ChartLegendContent />} />
          <Chart label={`Visitors by month, ${kind.toLowerCase()} chart`} />
          <ChartTooltip content={<ChartTooltipContent indicator={type === "line" ? "line" : "dot"} />} />
        </ChartContainer>
      </div>
      <Variants>
        <Variant label="Empty data">
          <div className="w-full">
            <ChartContainer config={VISITS_CONFIG} data={[]} index="month" height={160} />
          </div>
        </Variant>
        <Variant label="Area, one series, no legend">
          <div className="w-full">
            <ChartContainer config={{ desktop: VISITS_CONFIG.desktop! }} data={VISITS} index="month" type="area" height={160}>
              <Chart />
              <ChartTooltip />
            </ChartContainer>
          </div>
        </Variant>
      </Variants>
    </div>
  );
}

/* ---------------------------------------------------------------------------------- demos */

export const demos: KobraDemo[] = [
  {
    slug: "table",
    name: "Table",
    category: "Content",
    description: "Rows and columns of structured data.",
    differences:
      "Same eight parts and native props. Adds `align` on heads and cells and `mono` on cells, plus `containerClassName` for the scrolling card. Language marks are monograms in chart hues instead of the brand logos.",
    render: () => <TableDemo />,
  },
  {
    slug: "crm-table",
    name: "CRM Table",
    category: "Content",
    description: "Accounts with owners, pipeline and win odds, in resizable columns.",
    differences:
      "Original build on a native scrolling div (no Base UI Scroll Area). Tag tones map to our chart hues; the row menu passes the chosen action as a second argument to onRecordAction. Pinned columns move to the front so they can stick. Companies are fictional.",
    render: () => <CrmDemo />,
  },
  {
    slug: "grouped-table",
    name: "Grouped Table",
    category: "Content",
    description: "Issues grouped by status, in a table whose columns glide into each row as you narrow it.",
    differences:
      "Original build: groups collapse with motion instead of Base UI Collapsible; the fields glide with motion shared layout. Three layouts (all columns, label inline, everything inline) switch at 760 and 600px. GroupedTableToolbar supplies the tabs; Kobra's view-options button is left out.",
    render: () => <GroupedDemo />,
  },
  {
    slug: "chart",
    name: "Chart",
    category: "Content",
    description: "Composable data visualizations, from Evil Charts.",
    differences:
      "Hand-drawn SVG instead of Recharts, so the parts are ChartContainer (holds data, config and type), Chart, ChartTooltip, ChartTooltipContent, ChartLegend and ChartLegendContent. Legend items toggle series (or slices); points are keyboard-focusable.",
    render: () => <ChartDemo />,
  },
];
