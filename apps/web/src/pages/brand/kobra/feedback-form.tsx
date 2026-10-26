// Kobra demos for /brand: see _demo.tsx. The feedback-form group: alert, progress, spinner,
// skeleton, empty (Feedback) and form, input, input-dissolve, textarea, button, toggle-group,
// filter-chips (Form controls).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useInView } from "motion/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowRight,
  ArrowUpRight,
  Bold,
  Download,
  Italic,
  LayoutGrid,
  Mail,
  Plus,
  RotateCcw,
  Search,
  Strikethrough,
  Trash2,
  Underline,
  WifiOff,
  X,
} from "@/components/icons-kobra";
import { Segmented } from "@/components/ui";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertAction, AlertDescription, AlertMark, AlertTitle, type AlertVariant } from "@/components/kobra/alert";
import { Button, type ButtonProps } from "@/components/kobra/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/kobra/empty";
import { FilterChips, type FilterChipItem } from "@/components/kobra/filter-chips";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage, useForm } from "@/components/kobra/form";
import { Field, FieldDescription, FieldError, FieldLabel, Input, InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, PasswordInput, passwordStrength, type InputSize } from "@/components/kobra/input";
import { InputDissolve } from "@/components/kobra/input-dissolve";
import { Kbd, MOD_KEY } from "@/components/kobra/kbd";
import { Progress, ProgressIndicator, ProgressLabel, ProgressTrack, ProgressValue, type ProgressSize, type ProgressTone } from "@/components/kobra/progress";
import { Skeleton, SkeletonAvatar, SkeletonCard, SkeletonReveal, SkeletonText } from "@/components/kobra/skeleton";
import { Spinner, SpinnerStatus, type SpinnerVariant } from "@/components/kobra/spinner";
import { Textarea, type TextareaResize } from "@/components/kobra/textarea";
import { Toggle, ToggleGroup, ToggleGroupItem } from "@/components/kobra/toggle-group";
import { PEOPLE, Stage, Variant, Variants, type KobraDemo } from "./_demo";

// ---------------------------------------------------------------- demo chrome

/** A small labelled control row above a demo. */
function Controls({ children }: { children: ReactNode }) {
  return <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-3">{children}</div>;
}
function Control({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex max-w-full min-w-0 items-center gap-2">
      <span className="shrink-0 font-mono text-[11px] tracking-wide text-tertiary uppercase">{label}</span>
      <div className="min-w-0 overflow-x-auto">{children}</div>
    </div>
  );
}
function SwitchControl({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 font-mono text-[11px] tracking-wide text-tertiary uppercase">
      <Switch checked={checked} onCheckedChange={onChange} />
      {label}
    </label>
  );
}
function Select<T extends string>({ value, options, onChange, label }: { value: T; options: readonly T[]; onChange: (v: T) => void; label: string }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)} className="input h-8 w-auto py-0 pe-8 text-[13px]">
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- alert

const ALERT_COPY: Record<AlertVariant, { title: string; body: ReactNode; action?: string }> = {
  error: {
    title: "Deploy failed",
    body: (
      <>
        The build on main exited with code 1. <a href="#kobra-alert">View the logs</a>
      </>
    ),
    action: "Retry",
  },
  warning: { title: "Heads up", body: "Your workspace has been updated." },
  success: { title: "Migration applied", body: "Applied in 9.9s. Every project now belongs to a workspace.", action: "Undo" },
  info: { title: "Scheduled runs", body: "Agents can now wake on a timer. Set one from Routines." },
};

function AlertDemo() {
  const [variant, setVariant] = useState<AlertVariant>("warning");
  const [mark, setMark] = useState(true);
  const [action, setAction] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  const c = ALERT_COPY[variant];
  return (
    <>
      <Controls>
        <Control label="Preview">
          <Segmented className="w-max whitespace-nowrap" value={variant} options={["error", "warning", "success", "info"] as const} onChange={setVariant} />
        </Control>
        <SwitchControl label="Mark" checked={mark} onChange={setMark} />
        <SwitchControl label="Action" checked={action} onChange={setAction} />
      </Controls>
      <Stage minHeight={150} className="mb-6">
        <Alert variant={variant} className="max-w-sm">
          {mark && <AlertMark />}
          <AlertTitle>{c.title}</AlertTitle>
          <AlertDescription>{c.body}</AlertDescription>
          {action && (
            <AlertAction>
              {c.action ? (
                <Button size="xs" variant="outline">
                  {c.action}
                </Button>
              ) : (
                <InputGroupButton aria-label="Dismiss" className="text-current hover:text-foreground">
                  <X weight="bold" />
                </InputGroupButton>
              )}
            </AlertAction>
          )}
        </Alert>
      </Stage>
      <Variants>
        <Variant label="Dismissible">
          <div className="w-full">
            <AnimatePresence initial={false} mode="wait">
              {dismissed ? (
                <motion.div key="gone" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <Button size="sm" variant="ghost" onClick={() => setDismissed(false)}>
                    <RotateCcw /> Show the alert again
                  </Button>
                </motion.div>
              ) : (
                <motion.div key="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.15 }}>
                  <Alert variant="info">
                    <AlertMark />
                    <AlertTitle>New connector</AlertTitle>
                    <AlertDescription>Linear is ready to connect.</AlertDescription>
                    <AlertAction>
                      <InputGroupButton aria-label="Dismiss" onClick={() => setDismissed(true)} className="text-current">
                        <X weight="bold" />
                      </InputGroupButton>
                    </AlertAction>
                  </Alert>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </Variant>
        <Variant label="Title only, no mark">
          <Alert variant="success">
            <AlertTitle>Saved. Changes apply to the next run.</AlertTitle>
          </Alert>
        </Variant>
        <Variant label="Long text wraps">
          <Alert variant="error">
            <AlertMark />
            <AlertTitle>Couldn't reach acme-prod-eu-west-1.supabase.co</AlertTitle>
            <AlertDescription>
              <p>The connection timed out after 30 seconds while running the dry run. Nothing was changed.</p>
              <p>
                Check the project is awake, then <a href="#kobra-alert">try again</a>.
              </p>
            </AlertDescription>
            <AlertAction>
              <Button size="xs" variant="outline">
                Retry
              </Button>
            </AlertAction>
          </Alert>
        </Variant>
        <Variant label="Description only">
          <Alert variant="warning">
            <AlertMark />
            <AlertDescription>Your trial ends in 3 days.</AlertDescription>
          </Alert>
        </Variant>
      </Variants>
    </>
  );
}

// ---------------------------------------------------------------- progress

function ProgressDemo() {
  const [size, setSize] = useState<ProgressSize>("sm");
  const [tone, setTone] = useState<ProgressTone>("auto");
  const [value, setValue] = useState(8);
  const [playing, setPlaying] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref);
  useEffect(() => {
    if (!playing || !inView) return;
    const t = window.setTimeout(
      () => setValue((v) => (v >= 100 ? 0 : Math.min(100, v + 4 + Math.round(Math.random() * 14)))),
      value >= 100 ? 1600 : 700,
    );
    return () => window.clearTimeout(t);
  }, [value, playing, inView]);
  return (
    <div ref={ref}>
      <Controls>
        <Control label="Size">
          <Segmented className="w-max whitespace-nowrap" value={size} options={["sm", "md", "lg"] as const} onChange={setSize} />
        </Control>
        <Control label="Tone">
          <Select label="Tone" value={tone} options={["auto", "default", "success", "warning", "destructive", "brand"] as const} onChange={setTone} />
        </Control>
        <Button size="sm" variant="outline" onClick={() => setPlaying((p) => !p)}>
          {playing ? "Pause" : "Play"}
        </Button>
      </Controls>
      <Stage minHeight={120} className="mb-6">
        <Progress value={value} size={size} tone={tone} className="max-w-sm">
          <ProgressLabel>Uploading assets</ProgressLabel>
          <ProgressValue />
          <ProgressTrack>
            <ProgressIndicator />
          </ProgressTrack>
        </Progress>
      </Stage>
      <Variants>
        <Variant label="0">
          <Progress value={0} size={size} tone={tone}>
            <ProgressLabel>Queued</ProgressLabel>
            <ProgressValue />
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
        </Variant>
        <Variant label="50">
          <Progress value={50} size={size} tone={tone}>
            <ProgressLabel>Indexing</ProgressLabel>
            <ProgressValue>{(p) => `${p} of 100 files`}</ProgressValue>
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
        </Variant>
        <Variant label="100 (auto turns green)">
          <Progress value={100} size={size} tone={tone}>
            <ProgressLabel>Backup complete</ProgressLabel>
            <ProgressValue />
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
        </Variant>
        <Variant label="Indeterminate">
          <Progress value={null} size={size} tone={tone}>
            <ProgressLabel>Preparing the build</ProgressLabel>
            <ProgressValue />
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
        </Variant>
        <Variant label="Bare bar">
          <Progress value={68} size={size} tone={tone} aria-label="Storage used" />
        </Variant>
        <Variant label="Disabled">
          <Progress value={30} size={size} disabled>
            <ProgressLabel>Sync paused</ProgressLabel>
            <ProgressValue />
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
        </Variant>
      </Variants>
    </div>
  );
}

// ---------------------------------------------------------------- spinner

function SpinnerDemo() {
  const [variant, setVariant] = useState<SpinnerVariant>("default");
  const [dynamic, setDynamic] = useState(true);
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);
  return (
    <>
      <Controls>
        <Control label="Variant">
          <Segmented className="w-max whitespace-nowrap" value={variant} options={["default", "gradient", "bars"] as const} onChange={setVariant} />
        </Control>
        <SwitchControl label="Dynamic" checked={dynamic} onChange={setDynamic} />
      </Controls>
      <Stage minHeight={170} className="mb-6">
        <div className="flex flex-col items-center gap-6">
          <SpinnerStatus
            variant={variant}
            dynamic={dynamic}
            done={done}
            title="Deploy to production"
            description="4 steps"
            doneTitle="Deployed to production"
            doneDescription="4 of 4 steps · 38s"
          />
          <Button size="sm" variant="outline" onClick={() => setDone((d) => !d)}>
            {done ? "Back to loading" : "Complete"}
          </Button>
        </div>
      </Stage>
      <Variants cols={3}>
        <Variant label="Variants">
          <Spinner variant="default" dynamic={dynamic} />
          <Spinner variant="gradient" dynamic={dynamic} />
          <Spinner variant="bars" />
        </Variant>
        <Variant label="Sizes">
          {[14, 20, 28, 40].map((s) => (
            <Spinner key={s} size={s} variant={variant} dynamic={dynamic} />
          ))}
        </Variant>
        <Variant label="Tones">
          <Spinner variant={variant} dynamic={dynamic} className="text-running" label="Running" />
          <Spinner variant={variant} dynamic={dynamic} className="text-muted-foreground" />
          <Spinner variant={variant} dynamic={dynamic} done label="Finished" />
        </Variant>
        <Variant label="In buttons" className="sm:col-span-2 lg:col-span-3">
          <Button
            loading={saving}
            loadingText="Saving…"
            onClick={async () => {
              setSaving(true);
              await wait(1600);
              setSaving(false);
            }}
          >
            Save changes
          </Button>
          <Button variant="outline" loading loadingText="Deploying…">
            Deploy
          </Button>
          <Button variant="secondary" size="icon" loading aria-label="Refreshing">
            <RotateCcw />
          </Button>
        </Variant>
      </Variants>
    </>
  );
}

// ---------------------------------------------------------------- skeleton

function SkeletonDemo() {
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      <Stage minHeight={170} className="mb-6">
        <div className="flex w-72 max-w-full flex-col gap-4">
          <SkeletonReveal
            loading={!loaded}
            skeleton={
              <div className="flex items-center gap-3">
                <SkeletonAvatar />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-3 w-2/3" />
                  <Skeleton className="h-3 w-full" />
                </div>
              </div>
            }
          >
            <div className="flex items-center gap-3">
              <img src={PEOPLE[0]!.photo} alt="" className="size-10 shrink-0 rounded-full bg-muted object-cover" />
              <div className="min-w-0">
                <p className="truncate text-sm leading-tight font-medium text-foreground">{PEOPLE[0]!.name}</p>
                <p className="truncate text-sm leading-tight text-muted-foreground">Design engineer</p>
              </div>
            </div>
          </SkeletonReveal>
          <Button size="sm" variant="outline" className="self-start" onClick={() => setLoaded((l) => !l)}>
            {loaded ? "Hide" : "Reveal"}
          </Button>
        </div>
      </Stage>
      <Variants cols={3}>
        <Variant label="Avatars">
          <SkeletonAvatar size="sm" />
          <SkeletonAvatar size="md" />
          <SkeletonAvatar size="lg" />
          <SkeletonAvatar size="xl" />
          <Skeleton className="size-10 rounded-lg" />
        </Variant>
        <Variant label="Lines">
          <SkeletonText lines={3} />
        </Variant>
        <Variant label="List rows">
          <div className="flex w-full flex-col gap-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3">
                <SkeletonAvatar size="md" />
                <Skeleton className="h-3 flex-1" />
                <Skeleton className="h-6 w-14 rounded-full" />
              </div>
            ))}
          </div>
        </Variant>
        <Variant label="Cards" className="sm:col-span-2 lg:col-span-3">
          <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-3">
            <SkeletonCard />
            <SkeletonCard className="max-sm:hidden" />
            <SkeletonCard media={false} className="max-sm:hidden" />
          </div>
        </Variant>
      </Variants>
    </>
  );
}

// ---------------------------------------------------------------- empty

type EmptyPreview = "Projects" | "No results" | "Error" | "Team" | "In a card";

function EmptyDemo() {
  const [preview, setPreview] = useState<EmptyPreview>("Projects");
  const [retrying, setRetrying] = useState(false);
  const [query, setQuery] = useState("invoice-v2-final");
  return (
    <>
      <Controls>
        <Control label="Preview">
          <Segmented className="w-max whitespace-nowrap" value={preview} options={["Projects", "No results", "Error", "Team", "In a card"] as const} onChange={setPreview} />
        </Control>
      </Controls>
      <Stage minHeight={300}>
        {preview === "Projects" && (
          <Empty>
            <EmptyHeader>
              <EmptyMedia>
                <LayoutGrid />
              </EmptyMedia>
              <EmptyTitle>No projects yet</EmptyTitle>
              <EmptyDescription>Create your first project to get started.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm">
                <Plus weight="bold" /> New project
              </Button>
              <Button size="sm" variant="ghost">
                <Download /> Import
              </Button>
            </EmptyContent>
          </Empty>
        )}
        {preview === "No results" && (
          <Empty>
            <EmptyHeader>
              <EmptyMedia>
                <Search />
              </EmptyMedia>
              <EmptyTitle className="max-w-full truncate">{query ? <>No results for “{query}”</> : "Search everything"}</EmptyTitle>
              <EmptyDescription>{query ? "Check the spelling or try a broader term." : "Type to search agents, runs and files."}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              {query ? (
                <Button size="sm" variant="outline" onClick={() => setQuery("")}>
                  Clear search
                </Button>
              ) : (
                <Button size="sm" variant="outline" onClick={() => setQuery("invoice-v2-final")}>
                  Search again
                </Button>
              )}
            </EmptyContent>
          </Empty>
        )}
        {preview === "Error" && (
          <Empty>
            <EmptyHeader>
              <EmptyMedia tone="destructive">
                <WifiOff />
              </EmptyMedia>
              <EmptyTitle>Couldn't load runs</EmptyTitle>
              <EmptyDescription>
                The server didn't answer. Your work is safe; <a href="#kobra-empty">check the status page</a> or retry.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                size="sm"
                variant="outline"
                loading={retrying}
                loadingText="Retrying…"
                onClick={async () => {
                  setRetrying(true);
                  await wait(1400);
                  setRetrying(false);
                }}
              >
                <RotateCcw /> Retry
              </Button>
            </EmptyContent>
          </Empty>
        )}
        {preview === "Team" && (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="default">
                {PEOPLE.slice(0, 3).map((p) => (
                  <img key={p.name} src={p.photo} alt="" className="size-10 bg-muted object-cover" />
                ))}
              </EmptyMedia>
              <EmptyTitle>Nobody else is here yet</EmptyTitle>
              <EmptyDescription>Invite teammates to share agents, routines and runs.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button size="sm">
                <Mail /> Invite teammates
              </Button>
            </EmptyContent>
          </Empty>
        )}
        {preview === "In a card" && (
          <div className="w-full max-w-md rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-3 text-sm font-medium">Routines</div>
            <Empty bordered={false}>
              <EmptyHeader>
                <EmptyTitle>No routines scheduled</EmptyTitle>
                <EmptyDescription>A routine wakes an agent on a timer: every weekday at 9:00, the first of the month, or every hour.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button size="sm" variant="secondary">
                  <Plus weight="bold" /> Add a routine
                </Button>
              </EmptyContent>
            </Empty>
          </div>
        )}
      </Stage>
    </>
  );
}

// ---------------------------------------------------------------- form

type SignUp = { username: string; password: string };

function FormDemo() {
  const [mode, setMode] = useState<"onBlur" | "onSubmit">("onBlur");
  return (
    <>
      <Controls>
        <Control label="Validate">
          <Segmented className="w-max whitespace-nowrap" value={mode} options={["onBlur", "onSubmit"] as const} onChange={setMode} />
        </Control>
        <span className="text-[13px] text-muted-foreground">Try @admin to see a server error.</span>
      </Controls>
      <Stage minHeight={360}>
        <SignUpForm key={mode} mode={mode} />
      </Stage>
    </>
  );
}

function SignUpForm({ mode }: { mode: "onBlur" | "onSubmit" }) {
  const form = useForm<SignUp>({
    defaultValues: { username: "", password: "" },
    mode,
    rules: {
      username: (v) => {
        const name = v.replace(/^@/, "");
        if (!name) return "Pick a username.";
        if (name.length < 3) return "At least 3 characters.";
        if (name.length > 20) return "At most 20 characters.";
        if (!/^[a-z0-9_]+$/.test(name)) return "Lowercase letters, numbers and underscores only.";
      },
      password: (v) => {
        if (!v) return "Choose a password.";
        if (v.length < 8) return "At least 8 characters.";
        if (passwordStrength(v) < 2) return "Add a capital letter and a number.";
      },
    },
  });
  const handle = form.values.username.replace(/^@/, "");
  return (
    <div className="w-72 max-w-full">
      <AnimatePresence initial={false} mode="wait">
        {form.isSubmitSuccessful ? (
          <motion.div key="done" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="flex flex-col gap-3">
            <Alert variant="success">
              <AlertMark />
              <AlertTitle>Account created</AlertTitle>
              <AlertDescription>Signed in as @{handle}.</AlertDescription>
            </Alert>
            <Button size="sm" variant="ghost" className="self-start" onClick={() => form.reset()}>
              <RotateCcw /> Start over
            </Button>
          </motion.div>
        ) : (
          <motion.div key="form" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            <Form
              form={form}
              onSubmit={form.handleSubmit(async (values) => {
                await wait(1200);
                const name = values.username.replace(/^@/, "");
                if (name === "admin") form.setError("username", `@${name} is taken. Try another.`);
              })}
            >
              <FormField
                form={form}
                name="username"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Username</FormLabel>
                    <FormControl>
                      <Input placeholder="@johndoe" autoComplete="username" spellCheck={false} autoCapitalize="none" {...field} />
                    </FormControl>
                    <FormDescription>Your public handle.</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                form={form}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Password</FormLabel>
                    <FormControl>
                      <PasswordInput strength autoComplete="new-password" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button type="submit" loading={form.isSubmitting} loadingText="Creating account…" className="self-start">
                Create account
              </Button>
            </Form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ---------------------------------------------------------------- input

type InputPreview = "Text" | "Password" | "Password with strength" | "With addons";

function InputDemo() {
  const [preview, setPreview] = useState<InputPreview>("Text");
  const [label, setLabel] = useState(true);
  const [description, setDescription] = useState(true);
  const [search, setSearch] = useState("");
  const [size, setSize] = useState<InputSize>("default");
  const copy: Record<InputPreview, { label: string; description: string }> = {
    Text: { label: "Email", description: "We only use this for sign-in." },
    Password: { label: "Password", description: "At least 8 characters." },
    "Password with strength": { label: "New password", description: "Mix cases, numbers and a symbol." },
    "With addons": { label: "Search", description: "Searches every component in the library." },
  };
  const c = copy[preview];
  return (
    <>
      <Controls>
        <Control label="Preview">
          <Segmented className="w-max whitespace-nowrap" value={preview} options={["Text", "Password", "Password with strength", "With addons"] as const} onChange={setPreview} />
        </Control>
        <SwitchControl label="Label" checked={label} onChange={setLabel} />
        <SwitchControl label="Description" checked={description} onChange={setDescription} />
      </Controls>
      <Stage minHeight={170} className="mb-6">
        <Field className="w-72 max-w-full">
          {label ? <FieldLabel>{c.label}</FieldLabel> : null}
          {preview === "Text" && <Input type="email" placeholder="Email address" aria-label={label ? undefined : c.label} />}
          {preview === "Password" && <PasswordInput placeholder="Password" aria-label={label ? undefined : c.label} />}
          {preview === "Password with strength" && <PasswordInput strength autoComplete="new-password" placeholder="Password" aria-label={label ? undefined : c.label} />}
          {preview === "With addons" && (
            <InputGroup>
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput type="search" placeholder="Search components" value={search} onValueChange={setSearch} aria-label={label ? undefined : c.label} />
              <InputGroupAddon align="inline-end">
                {search ? (
                  <InputGroupButton aria-label="Clear search" onClick={() => setSearch("")}>
                    <X weight="bold" />
                  </InputGroupButton>
                ) : (
                  <Kbd>{MOD_KEY === "⌘" ? "⌘K" : "Ctrl K"}</Kbd>
                )}
              </InputGroupAddon>
            </InputGroup>
          )}
          {description ? <FieldDescription>{c.description}</FieldDescription> : null}
        </Field>
      </Stage>
      <Controls>
        <Control label="Size">
          <Segmented className="w-max whitespace-nowrap" value={size} options={["sm", "default", "lg"] as const} onChange={setSize} />
        </Control>
      </Controls>
      <Variants cols={3}>
        <Variant label="Invalid">
          <Field invalid className="w-full">
            <FieldLabel>Email</FieldLabel>
            <Input size={size} type="email" defaultValue="maya@shipwith" />
            <FieldError>Enter a full address, like maya@shipwith.si.</FieldError>
          </Field>
        </Variant>
        <Variant label="Disabled">
          <Field disabled className="w-full">
            <FieldLabel>Workspace</FieldLabel>
            <Input size={size} defaultValue="acme" />
            <FieldDescription>Only owners can rename it.</FieldDescription>
          </Field>
        </Variant>
        <Variant label="Prefix and suffix">
          <Field className="w-full">
            <FieldLabel>Subdomain</FieldLabel>
            <InputGroup size={size}>
              <InputGroupAddon className="font-mono text-xs">https://</InputGroupAddon>
              <InputGroupInput defaultValue="acme" className="font-mono" />
              <InputGroupAddon align="inline-end" className="pe-3 font-mono text-xs">
                .shipwith.si
              </InputGroupAddon>
            </InputGroup>
          </Field>
        </Variant>
        <Variant label="Long value">
          <Input size={size} aria-label="Webhook URL" defaultValue="https://hooks.shipwith.si/v1/agents/maya/routines/weekday-digest?token=redacted" />
        </Variant>
        <Variant label="Read-only">
          <Input size={size} aria-label="Project ID" readOnly defaultValue="prj_7f3a9c21" className="font-mono" />
        </Variant>
        <Variant label="Sizes">
          <div className="flex w-full flex-col gap-2">
            <Input size="sm" placeholder="Small" aria-label="Small" />
            <Input placeholder="Default" aria-label="Default" />
            <Input size="lg" placeholder="Large" aria-label="Large" />
          </div>
        </Variant>
      </Variants>
    </>
  );
}

// ---------------------------------------------------------------- input dissolve

function InputDissolveDemo() {
  const [spent, setSpent] = useState<{ id: number; text: string }[]>([]);
  const next = useRef(0);
  return (
    <>
      <Stage minHeight={200} className="mb-6">
        <div className="flex w-full max-w-xs flex-col gap-4">
          <InputDissolve placeholder="Type something, then Enter" onValueSubmit={(text) => setSpent((s) => [{ id: next.current++, text }, ...s].slice(0, 3))} />
          <div className="flex min-h-7 flex-wrap gap-1.5" aria-label="Spent values">
            <AnimatePresence initial={false}>
              {spent.map((s) => (
                <motion.span
                  key={s.id}
                  layout
                  initial={{ opacity: 0, y: -6, filter: "blur(4px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.25, delay: 0.5 }}
                  className="chip max-w-full truncate"
                >
                  {s.text}
                </motion.span>
              ))}
            </AnimatePresence>
            {spent.length === 0 && <span className="text-[13px] text-tertiary">Spent values land here. An empty submit shakes.</span>}
          </div>
        </div>
      </Stage>
      <Variants>
        <Variant label="Prefilled long value">
          <InputDissolve defaultValue="Ship the onboarding checklist before the Thursday review" label="Task" />
        </Variant>
        <Variant label="Disabled">
          <InputDissolve disabled placeholder="Read-only workspace" label="Disabled field" />
        </Variant>
      </Variants>
    </>
  );
}

// ---------------------------------------------------------------- textarea

function TextareaDemo() {
  const [resize, setResize] = useState<TextareaResize>("both");
  const [autoGrow, setAutoGrow] = useState(false);
  return (
    <>
      <Controls>
        <Control label="Resize">
          <Segmented className="w-max whitespace-nowrap" value={resize} options={["both", "vertical", "horizontal", "none"] as const} onChange={setResize} />
        </Control>
        <SwitchControl label="Auto-grow" checked={autoGrow} onChange={setAutoGrow} />
      </Controls>
      <Stage minHeight={170} className="mb-6">
        <Textarea aria-label="Message" placeholder="Write a message…" resize={resize} autoGrow={autoGrow} rows={autoGrow ? 1 : 3} maxRows={6} className="w-72" />
      </Stage>
      <Variants cols={3}>
        <Variant label="Character limit">
          <Field className="w-full">
            <FieldLabel>Status</FieldLabel>
            <Textarea limit={80} defaultValue="Moving the weekly digest to Mondays; the Friday run keeps timing out." />
          </Field>
        </Variant>
        <Variant label="Invalid">
          <Field invalid className="w-full">
            <FieldLabel>Instructions</FieldLabel>
            <Textarea defaultValue="do the thing" />
            <FieldError>Say what to do and when; at least 20 characters.</FieldError>
          </Field>
        </Variant>
        <Variant label="Disabled">
          <Field disabled className="w-full">
            <FieldLabel>System prompt</FieldLabel>
            <Textarea defaultValue="Managed by your workspace owner." />
          </Field>
        </Variant>
      </Variants>
    </>
  );
}

// ---------------------------------------------------------------- button

const VARIANTS = ["default", "destructive", "outline", "secondary", "ghost", "link", "push"] as const;
const SIZES = ["xs", "sm", "default", "lg", "xl", "icon-xs", "icon-sm", "icon", "icon-lg"] as const;
type BVariant = (typeof VARIANTS)[number];
type BSize = (typeof SIZES)[number];

function ButtonDemo() {
  const [variant, setVariant] = useState<BVariant>("default");
  const [size, setSize] = useState<BSize>("default");
  const [loading, setLoading] = useState(false);
  const [disabled, setDisabled] = useState(false);
  const [rounded, setRounded] = useState(true);
  const [flat, setFlat] = useState(false);
  const [saving, setSaving] = useState(false);
  const look: Pick<ButtonProps, "rounded" | "flat"> = { rounded, flat };
  const isIcon = size.startsWith("icon");
  return (
    <>
      <Controls>
        <Control label="Variant">
          <Select label="Variant" value={variant} options={VARIANTS} onChange={setVariant} />
        </Control>
        <Control label="Size">
          <Select label="Size" value={size} options={SIZES} onChange={setSize} />
        </Control>
        <SwitchControl label="Loading" checked={loading} onChange={setLoading} />
        <SwitchControl label="Disabled" checked={disabled} onChange={setDisabled} />
        <SwitchControl label="Rounded" checked={rounded} onChange={setRounded} />
        <SwitchControl label="Flat" checked={flat} onChange={setFlat} />
      </Controls>
      <Stage minHeight={140} className="mb-6">
        <Button variant={variant} size={size} loading={loading} disabled={disabled} {...look} aria-label={isIcon ? "Add" : undefined}>
          {isIcon ? <Plus weight="bold" /> : "Label"}
        </Button>
      </Stage>
      <Variants>
        <Variant label="Variants" className="sm:col-span-2">
          {VARIANTS.map((v) => (
            <Button key={v} variant={v} {...look}>
              {v === "default" ? "Default" : v[0]!.toUpperCase() + v.slice(1)}
            </Button>
          ))}
        </Variant>
        <Variant label="Sizes" className="sm:col-span-2">
          {(["xs", "sm", "default", "lg", "xl"] as const).map((s) => (
            <Button key={s} size={s} variant={variant} {...look}>
              {s === "default" ? "Default" : s.toUpperCase()}
            </Button>
          ))}
        </Variant>
        <Variant label="Icon buttons">
          {(["icon-xs", "icon-sm", "icon", "icon-lg"] as const).map((s) => (
            <Button key={s} size={s} variant={variant === "link" ? "ghost" : variant} {...look} aria-label={`Add (${s})`}>
              <Plus weight="bold" />
            </Button>
          ))}
        </Variant>
        <Variant label="With icons">
          <Button variant="outline" {...look}>
            <Download /> Export
          </Button>
          <Button {...look}>
            Continue <ArrowRight />
          </Button>
          <Button variant="destructive" {...look}>
            <Trash2 /> Delete
          </Button>
        </Variant>
        <Variant label="Loading (click Save)">
          <Button
            loading={saving}
            loadingText="Saving…"
            {...look}
            onClick={async () => {
              setSaving(true);
              await wait(1600);
              setSaving(false);
            }}
          >
            Save
          </Button>
          <Button variant="secondary" loading loadingText="Saving…" {...look}>
            Save
          </Button>
        </Variant>
        <Variant label="Disabled">
          <Button disabled {...look}>
            Publish
          </Button>
          <Button variant="outline" disabled {...look}>
            Publish
          </Button>
          <Button variant="push" disabled {...look}>
            Publish
          </Button>
        </Variant>
        <Variant label="Render as a link">
          <Button variant="outline" {...look} render={<a href="https://kobra.systems/components/button" target="_blank" rel="noreferrer" />}>
            Kobra docs <ArrowUpRight />
          </Button>
          <Button variant="link" render={<a href="#kobra-button" />}>
            Jump to top
          </Button>
        </Variant>
      </Variants>
    </>
  );
}

// ---------------------------------------------------------------- toggle group

function ToggleGroupDemo() {
  const [preview, setPreview] = useState<"Group" | "Single toggle">("Group");
  const [variant, setVariant] = useState<"default" | "outline">("outline");
  const [size, setSize] = useState<"sm" | "default" | "lg">("default");
  const [joined, setJoined] = useState(true);
  const [align, setAlign] = useState("left");
  const [marks, setMarks] = useState<string[]>(["bold"]);
  const [bold, setBold] = useState(false);
  const spacing = joined ? 0 : 1;
  return (
    <>
      <Controls>
        <Control label="Preview">
          <Segmented className="w-max whitespace-nowrap" value={preview} options={["Group", "Single toggle"] as const} onChange={setPreview} />
        </Control>
        <Control label="Variant">
          <Segmented className="w-max whitespace-nowrap" value={variant} options={["default", "outline"] as const} onChange={setVariant} />
        </Control>
        <Control label="Size">
          <Segmented className="w-max whitespace-nowrap" value={size} options={["sm", "default", "lg"] as const} onChange={setSize} />
        </Control>
        <SwitchControl label="Joined" checked={joined} onChange={setJoined} />
      </Controls>
      <Stage minHeight={140} className="mb-6">
        <div className="flex flex-col items-center gap-3">
          {preview === "Group" ? (
            <ToggleGroup type="single" aria-label="Text alignment" value={align} onValueChange={(v) => v && setAlign(v)} variant={variant} size={size} spacing={spacing}>
              <ToggleGroupItem value="left" aria-label="Align left">
                <AlignLeft />
              </ToggleGroupItem>
              <ToggleGroupItem value="center" aria-label="Align center">
                <AlignCenter />
              </ToggleGroupItem>
              <ToggleGroupItem value="right" aria-label="Align right">
                <AlignRight />
              </ToggleGroupItem>
              <ToggleGroupItem value="justify" aria-label="Justify">
                <AlignJustify />
              </ToggleGroupItem>
            </ToggleGroup>
          ) : (
            <Toggle aria-label="Bold" pressed={bold} onPressedChange={setBold} variant={variant} size={size}>
              <Bold weight="bold" />
            </Toggle>
          )}
          <span className="font-mono text-[11px] text-tertiary">{preview === "Group" ? `align: ${align}` : `bold: ${bold ? "on" : "off"}`}</span>
        </div>
      </Stage>
      <Variants>
        <Variant label="Multiple (formatting)">
          <ToggleGroup type="multiple" aria-label="Formatting" value={marks} onValueChange={setMarks} variant={variant} size={size} spacing={spacing}>
            <ToggleGroupItem value="bold" aria-label="Bold">
              <Bold />
            </ToggleGroupItem>
            <ToggleGroupItem value="italic" aria-label="Italic">
              <Italic />
            </ToggleGroupItem>
            <ToggleGroupItem value="underline" aria-label="Underline">
              <Underline />
            </ToggleGroupItem>
            <ToggleGroupItem value="strike" aria-label="Strikethrough">
              <Strikethrough />
            </ToggleGroupItem>
          </ToggleGroup>
          <span className="font-mono text-[11px] text-tertiary">[{marks.join(", ")}]</span>
        </Variant>
        <Variant label="Text items, one disabled">
          <ToggleGroup type="single" defaultValue="board" aria-label="View" variant={variant} size={size} spacing={spacing}>
            <ToggleGroupItem value="list">List</ToggleGroupItem>
            <ToggleGroupItem value="board">Board</ToggleGroupItem>
            <ToggleGroupItem value="timeline" disabled>
              Timeline
            </ToggleGroupItem>
          </ToggleGroup>
        </Variant>
        <Variant label="Vertical">
          <ToggleGroup type="single" defaultValue="center" orientation="vertical" aria-label="Vertical alignment" variant={variant} size={size} spacing={spacing}>
            <ToggleGroupItem value="left" aria-label="Align left">
              <AlignLeft />
            </ToggleGroupItem>
            <ToggleGroupItem value="center" aria-label="Align center">
              <AlignCenter />
            </ToggleGroupItem>
            <ToggleGroupItem value="right" aria-label="Align right">
              <AlignRight />
            </ToggleGroupItem>
          </ToggleGroup>
        </Variant>
        <Variant label="Toggles, disabled">
          <Toggle aria-label="Bold" defaultPressed variant={variant} size={size}>
            <Bold weight="bold" />
          </Toggle>
          <Toggle aria-label="Italic" disabled variant={variant} size={size}>
            <Italic />
          </Toggle>
          <Toggle variant={variant} size={size}>
            <Underline /> Underline
          </Toggle>
        </Variant>
      </Variants>
    </>
  );
}

// ---------------------------------------------------------------- filter chips

const CHIPS: FilterChipItem[] = [
  { label: "Agents", value: "agents", count: 8 },
  { label: "Routines", value: "routines", count: 5 },
  { label: "Projects", value: "projects", count: 3 },
  { label: "Connectors", value: "connectors", count: 2 },
];

const MANY: FilterChipItem[] = [
  { label: "Running", value: "running", count: 4 },
  { label: "Needs review", value: "review", count: 12 },
  { label: "Failed", value: "failed", count: 1 },
  { label: "Scheduled for later this week", value: "scheduled", count: 27 },
  { label: "Done", value: "done", count: 140 },
  { label: "Archived", value: "archived" },
  { label: "Drafts", value: "drafts", disabled: true },
];

function FilterChipsDemo() {
  const [value, setValue] = useState<string[]>(["agents", "routines"]);
  const [many, setMany] = useState<string[]>(["review", "failed"]);
  const [clearable, setClearable] = useState(true);
  return (
    <>
      <Controls>
        <SwitchControl label="Clearable" checked={clearable} onChange={setClearable} />
      </Controls>
      <Stage minHeight={140} className="mb-6">
        <div className="flex min-w-0 flex-col items-center gap-3">
          <FilterChips items={CHIPS} value={value} onChange={setValue} clearable={clearable} aria-label="Show" />
          <span className="font-mono text-[11px] text-tertiary">[{value.join(", ")}]</span>
        </div>
      </Stage>
      <Variants>
        <Variant label="Many, wrapping; one disabled" className="sm:col-span-2">
          <FilterChips items={MANY} value={many} onChange={setMany} clearable={clearable} aria-label="Run status" />
        </Variant>
        <Variant label="No counts">
          <FilterChipsLocal />
        </Variant>
        <Variant label="Empty">
          <FilterChips items={[]} value={[]} onChange={() => {}} />
        </Variant>
      </Variants>
    </>
  );
}

function FilterChipsLocal() {
  const [v, setV] = useState<string[]>(["week"]);
  return (
    <FilterChips
      items={[
        { label: "Today", value: "today" },
        { label: "This week", value: "week" },
        { label: "This month", value: "month" },
      ]}
      value={v}
      onChange={setV}
      aria-label="Date range"
    />
  );
}

// ---------------------------------------------------------------- demos

export const demos: KobraDemo[] = [
  {
    slug: "alert",
    name: "Alert",
    category: "Feedback",
    description: "A callout for important contextual information.",
    differences:
      "The description reads in our secondary ink rather than the tone colour, for contrast on the tinted panel; info uses the chart blue (the info token). Tone icons are Phosphor; the action sits in its own grid column instead of absolute padding.",
    render: () => <AlertDemo />,
  },
  {
    slug: "progress",
    name: "Progress",
    category: "Feedback",
    description: "The completion state of a task.",
    differences:
      "Built on Radix Progress rather than Base UI. Adds tones (ink that turns green when complete), three sizes and an indeterminate sliding bar. The value is display-only, so there's no onValueChange; the value text counts toward each new value.",
    render: () => <ProgressDemo />,
  },
  {
    slug: "spinner",
    name: "Spinner",
    category: "Feedback",
    description: "An indeterminate loading indicator.",
    differences:
      "Our own drawings: the gradient variant is a conic gradient masked to a ring with a round head, and done settles into a green disc whose check draws itself. The second part is SpinnerStatus (spinner, title and detail line).",
    render: () => <SpinnerDemo />,
  },
  {
    slug: "skeleton",
    name: "Skeleton",
    category: "Feedback",
    description: "A placeholder shown while content loads.",
    differences: "Adds ready-made shapes (SkeletonText, SkeletonAvatar, SkeletonCard) and SkeletonReveal, which cross-fades skeleton and content in one grid cell. The shimmer stops under reduced motion.",
    render: () => <SkeletonDemo />,
  },
  {
    slug: "empty",
    name: "Empty",
    category: "Feedback",
    description: "An empty-state layout with guidance.",
    differences: "EmptyMedia has a destructive tone for failed loads, and Empty takes bordered={false} for use inside a card. Copy is ours.",
    render: () => <EmptyDemo />,
  },
  {
    slug: "form",
    name: "Form",
    category: "Form controls",
    description: "Validated form composition.",
    differences:
      "No React Hook Form: a small useForm of our own (defaultValues, per-field rules, validate, onBlur / onSubmit / onChange mode, setError for server errors). Same seven parts; Form renders the <form> and takes `form`.",
    render: () => <FormDemo />,
  },
  {
    slug: "input",
    name: "Input",
    category: "Form controls",
    description: "A text input with its label, description and attached controls.",
    differences:
      "Our field (8px radius on paper, a hairline that turns ink on focus) instead of Base UI's. Field, InputGroup and PasswordInput live in the same file; the strength meter scores locally (length, mixed case and digits, symbols).",
    render: () => <InputDemo />,
  },
  {
    slug: "input-dissolve",
    name: "Input Dissolve",
    category: "Form controls",
    description: "A field that carries its value away once it is spent.",
    differences: "Our own canvas particle dissolve (a left-to-right sweep of drifting, swelling pixels). Empty submits shake and flash red; reduced motion fades the text in place.",
    render: () => <InputDissolveDemo />,
  },
  {
    slug: "textarea",
    name: "Textarea",
    category: "Form controls",
    description: "A multiline text input.",
    differences: "Adds auto-grow (capped at maxRows) and a soft character limit with a counter that turns orange near the end and red past it.",
    render: () => <TextareaDemo />,
  },
  {
    slug: "button",
    name: "Button",
    category: "Form controls",
    description: "A control that triggers an action.",
    differences:
      "Pills by default (DESIGN.md); rounded off gives 8px corners. Default size is our 36px rather than Kobra's lg. Focus is an outline so it never hides the raised edge; Push stands on a key edge it sinks into.",
    render: () => <ButtonDemo />,
  },
  {
    slug: "toggle-group",
    name: "Toggle Group",
    category: "Form controls",
    description: "A two-state control, alone or conjoined into a bar.",
    differences: "Built on Radix Toggle and ToggleGroup rather than Base UI. Adds `spacing` (0 joins the bar) and a vertical orientation.",
    render: () => <ToggleGroupDemo />,
  },
  {
    slug: "filter-chips",
    name: "Filter Chips",
    category: "Form controls",
    description: "Filter chips that join into one track as neighbors are chosen, after Spotify's library.",
    differences:
      "Chips wrap instead of scrolling sideways; one tab stop with arrow keys; adds an optional clear button and disabled chips.",
    render: () => <FilterChipsDemo />,
  },
];

