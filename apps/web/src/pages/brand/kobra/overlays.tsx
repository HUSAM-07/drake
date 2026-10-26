// Kobra demos for /brand: see _demo.tsx. The overlays group: dialog, sheet, drawer, popover,
// hover card, tooltip, dropdown menu and context menu.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Logo, Segmented } from "@/components/ui";
import { Switch } from "@/components/ui/switch";
import { ModelMark } from "@/components/Brand";
import {
  ArrowsLeftRight,
  Bell,
  Bookmark,
  Check,
  ChevronsUpDown,
  Globe,
  Mail,
  Minus,
  Plus,
  SealCheck,
  Search,
  Settings,
  Sparkles,
  Star,
  Trash2,
  UserPlus,
  X,
} from "@/components/icons-kobra";
import { Button } from "@/components/kobra/button";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogStep,
  DialogSteps,
  DialogTitle,
  DialogTrigger,
} from "@/components/kobra/dialog";
import { Sheet, SheetBody, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger, type SheetSide, type SheetSize } from "@/components/kobra/sheet";
import {
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
  DrawerWrapper,
} from "@/components/kobra/drawer";
import { Popover, PopoverArrow, PopoverClose, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/kobra/popover";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/kobra/hover-card";
import { Tooltip, TooltipContent, TooltipProvider, TooltipShortcut, TooltipTrigger } from "@/components/kobra/tooltip";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/kobra/dropdown-menu";
import {
  ContextMenu,
  ContextMenuCheckboxItem,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/kobra/context-menu";
import { PEOPLE, Stage, Variant, Variants, type KobraDemo } from "./_demo";

// ---------------------------------------------------------------- small helpers

/** A labelled field for the demos. */
function Field({ label, htmlFor, error, hint, children }: { label: string; htmlFor: string; error?: string | null; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-[13px] font-medium text-foreground-2">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="text-[12.5px] text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[12.5px] text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/** A labelled switch for demo controls. */
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <label htmlFor={id} className="inline-flex items-center gap-2 text-[13px] text-muted-foreground">
      <Switch id={id} checked={checked} onCheckedChange={onChange} data-sound={checked ? "toggleOff" : "toggleOn"} />
      {label}
    </label>
  );
}

function Controls({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-x-4 gap-y-2">{children}</div>;
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);

const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

// ---------------------------------------------------------------- dialog

const WS_STEPS = [
  { title: "Create your workspace", description: "Name it and pick its address. You can change both later." },
  { title: "Invite your teammates", description: "They get an email with a link that joins them to the workspace." },
  { title: "Workspace ready", description: "Agents, projects and runs you add now belong to it." },
];

function CreateWorkspaceDialog({ multiStep }: { multiStep: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [name, setName] = useState("Northwind");
  const [slug, setSlug] = useState("northwind");
  const [slugEdited, setSlugEdited] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [invites, setInvites] = useState<string[]>(["maya@northwind.dev"]);
  const [creating, setCreating] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const reset = () => {
    setStep(0);
    setName("Northwind");
    setSlug("northwind");
    setSlugEdited(false);
    setError(null);
    setEmail("");
    setEmailError(null);
    setInvites(["maya@northwind.dev"]);
    setCreating(false);
  };

  const next = () => {
    if (step === 0) {
      if (!name.trim()) return setError("Give the workspace a name.");
      if (!slug) return setError("The address needs at least one letter or number.");
      setError(null);
      setStep(1);
    } else if (step === 1) {
      setCreating(true);
      timer.current = window.setTimeout(() => {
        setCreating(false);
        setStep(2);
      }, 900);
    } else {
      setOpen(false);
    }
  };

  const addInvite = () => {
    const v = email.trim().toLowerCase();
    if (!v) return;
    if (!isEmail(v)) return setEmailError("That doesn't look like an email address.");
    setEmailError(null);
    setInvites((list) => (list.includes(v) ? list : [...list, v]));
    setEmail("");
  };

  const onEnter = (fn: () => void) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      fn();
    }
  };

  const copy = WS_STEPS[step]!;
  return (
    <Dialog
      multiStep={multiStep}
      open={open}
      onOpenChange={(o) => {
        if (o) reset();
        if (!creating) setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">Create workspace</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <div className="mb-2 flex gap-1" aria-hidden>
            {WS_STEPS.map((_, i) => (
              <span key={i} className={cn("h-1 w-6 rounded-full transition-colors duration-250", i <= step ? "bg-primary" : "bg-muted")} />
            ))}
          </div>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <DialogSteps step={step} onStepChange={setStep}>
            <DialogStep>
              <Field label="Workspace name" htmlFor={`${id}-name`} error={error}>
                <input
                  id={`${id}-name`}
                  className="input h-9"
                  value={name}
                  maxLength={48}
                  autoComplete="off"
                  aria-invalid={!!error || undefined}
                  aria-describedby={error ? `${id}-name-error` : undefined}
                  onKeyDown={onEnter(next)}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!slugEdited) setSlug(slugify(e.target.value));
                    setError(null);
                  }}
                />
              </Field>
              <Field label="Workspace URL" htmlFor={`${id}-slug`} hint="Lowercase letters, numbers and dashes.">
                <div className="flex h-9 min-w-0 items-center rounded-md border border-input bg-background transition-[border-color,box-shadow] duration-150 focus-within:border-ring focus-within:ring-3 focus-within:ring-border">
                  <span className="flex shrink-0 items-center gap-1.5 pl-3 text-sm text-muted-foreground select-none">
                    <Globe size={14} />
                    shipwith.si/
                  </span>
                  <input
                    id={`${id}-slug`}
                    className="h-full min-w-0 flex-1 bg-transparent pr-3 text-sm text-foreground focus-visible:outline-none"
                    value={slug}
                    autoComplete="off"
                    spellCheck={false}
                    onKeyDown={onEnter(next)}
                    onChange={(e) => {
                      setSlugEdited(true);
                      setSlug(slugify(e.target.value.replace(/\s/g, "-")) + (e.target.value.endsWith("-") ? "-" : ""));
                    }}
                  />
                </div>
              </Field>
            </DialogStep>

            <DialogStep>
              <Field label="Email" htmlFor={`${id}-email`} error={emailError}>
                <div className="flex gap-2">
                  <input
                    id={`${id}-email`}
                    type="email"
                    className="input h-9 min-w-0 flex-1"
                    placeholder="name@company.com"
                    value={email}
                    aria-invalid={!!emailError || undefined}
                    aria-describedby={emailError ? `${id}-email-error` : undefined}
                    onKeyDown={onEnter(addInvite)}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setEmailError(null);
                    }}
                  />
                  <Button variant="secondary" onClick={addInvite} disabled={!email.trim()}>
                    <UserPlus />
                    Add
                  </Button>
                </div>
              </Field>
              {invites.length ? (
                <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto" aria-label="Invited">
                  {invites.map((m) => (
                    <li key={m} className="flex min-w-0 items-center gap-2 rounded-lg bg-muted py-1.5 pr-1.5 pl-3 text-sm">
                      <Mail size={14} className="shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate" title={m}>
                        {m}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${m}`}
                        data-sound="tap"
                        onClick={() => setInvites((list) => list.filter((x) => x !== m))}
                        className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground"
                      >
                        <X size={12} weight="bold" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-lg border border-dashed border-strong px-3 py-4 text-center text-[13px] text-muted-foreground">No one yet. You can invite people later from Settings.</p>
              )}
            </DialogStep>

            <DialogStep className="items-center py-2 text-center">
              <span className="flex size-10 items-center justify-center rounded-full bg-success-subtle text-success">
                <Check size={18} weight="bold" />
              </span>
              <div className="min-w-0">
                <p className="truncate font-medium">{name.trim() || "Workspace"}</p>
                <p className="truncate font-mono text-[13px] text-muted-foreground">shipwith.si/{slug}</p>
              </div>
              <p className="text-sm text-muted-foreground">
                {invites.length ? `${invites.length} invite${invites.length === 1 ? "" : "s"} sent.` : "No invites sent."}
              </p>
            </DialogStep>
          </DialogSteps>
        </DialogBody>
        <DialogFooter>
          {step === 1 && (
            <Button variant="ghost" className="sm:mr-auto" onClick={() => setStep(0)} disabled={creating}>
              Back
            </Button>
          )}
          {step < 2 && (
            <DialogClose asChild>
              <Button variant="outline" disabled={creating}>
                Cancel
              </Button>
            </DialogClose>
          )}
          <Button onClick={next} loading={creating} loadingText="Creating…">
            {step === 0 ? "Continue" : step === 1 ? (invites.length ? "Create and invite" : "Create workspace") : "Done"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteProjectDialog() {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const confirm = () => {
    setDeleting(true);
    timer.current = window.setTimeout(() => {
      setDeleting(false);
      setDeleted(true);
      setOpen(false);
    }, 800);
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Dialog alert open={open} onOpenChange={(o) => !deleting && setOpen(o)}>
        <DialogTrigger asChild>
          <Button variant="outline" className="text-destructive" disabled={deleted}>
            <Trash2 />
            Delete project
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader className="pr-5">
            <span className="mb-2 flex size-9 items-center justify-center rounded-full bg-destructive-subtle text-destructive">
              <Trash2 size={16} />
            </span>
            <DialogTitle>Delete project?</DialogTitle>
            <DialogDescription>
              This removes <span className="font-mono text-foreground">acme-prod</span>, its six agents and every run they kept. It can't be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-5">
            <DialogClose asChild>
              <Button variant="outline" disabled={deleting}>
                Cancel
              </Button>
            </DialogClose>
            <Button variant="destructive" onClick={confirm} loading={deleting} loadingText="Deleting…">
              Delete project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <span aria-live="polite" className="text-[13px] text-muted-foreground">
        {deleted && (
          <>
            Deleted acme-prod.{" "}
            <button type="button" className="text-foreground underline underline-offset-4" onClick={() => setDeleted(false)}>
              Restore
            </button>
          </>
        )}
      </span>
    </div>
  );
}

const NOTES = [
  ["Schedules", "Routines can now run on a cron expression or a plain sentence (“weekdays at 9”), and show their next three runs before you save."],
  ["Approvals", "Gmail drafts wait for you in Needs you. Allow sends it as written; Edit opens the draft in place."],
  ["Run receipts", "Every run ends with a receipt: what it read, what it changed, and how long each step took."],
  ["Migrations", "Dry-runs report row counts per table before anything is applied, and a failed apply rolls back on its own."],
  ["Models", "Agents can pin a model or follow the workspace default. Switching keeps the conversation."],
  ["Phones", "The board, the inbox and the composer all work one-handed; sheets rise from the bottom."],
  ["Search", "⌘K finds agents, runs and messages, and jumps to the exact line in a long transcript."],
  ["Exports", "Download a run, a project or the whole workspace as JSON, with attachments in a zip."],
];

function ReleaseNotesDialog() {
  return (
    <Dialog modal={false}>
      <DialogTrigger asChild>
        <Button variant="outline">What's new</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>What's new in shipwith</DialogTitle>
          <DialogDescription>Non-modal: the page behind stays usable. The body scrolls.</DialogDescription>
        </DialogHeader>
        <DialogBody className="max-h-80">
          <div className="flex flex-col gap-4 text-sm">
            {NOTES.map(([title, body]) => (
              <section key={title}>
                <h3 className="font-medium">{title}</h3>
                <p className="mt-0.5 text-muted-foreground">{body}</p>
              </section>
            ))}
          </div>
        </DialogBody>
        <DialogFooter className="pt-4">
          <DialogClose asChild>
            <Button>Got it</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DialogDemo() {
  return (
    <Stage minHeight={200}>
      <Variants cols={2} className="w-full">
        <Variant label="Multi step (default)">
          <CreateWorkspaceDialog multiStep />
        </Variant>
        <Variant label="Multi step off">
          <CreateWorkspaceDialog multiStep={false} />
        </Variant>
        <Variant label="Alert dialog">
          <DeleteProjectDialog />
        </Variant>
        <Variant label="Non-modal · long content">
          <ReleaseNotesDialog />
        </Variant>
      </Variants>
    </Stage>
  );
}

// ---------------------------------------------------------------- sheet

const ACTIVITY = Array.from({ length: 24 }, (_, i) => ({
  who: PEOPLE[i % PEOPLE.length]!.name,
  what: ["ran Daily digest", "approved a Gmail draft", "changed the schedule", "paused the agent", "edited the instructions", "added a connector"][i % 6]!,
  when: `${i + 2}h ago`,
}));

function SheetDemo() {
  const id = useId();
  const [side, setSide] = useState<SheetSide>("right");
  const [size, setSize] = useState<SheetSize>("default");
  const [long, setLong] = useState(false);
  const [modal, setModal] = useState(true);
  return (
    <div className="flex flex-col gap-4">
      <Controls>
        <Segmented value={side} options={["top", "right", "bottom", "left"] as const} onChange={setSide} />
        <Segmented value={size} options={["sm", "default", "lg", "xl", "full"] as const} onChange={setSize} />
        <Toggle label="Long content" checked={long} onChange={setLong} />
        <Toggle label="Modal" checked={modal} onChange={setModal} />
      </Controls>
      <Stage minHeight={180}>
        <Sheet modal={modal}>
          <SheetTrigger asChild>
            <Button variant="outline">Open sheet</Button>
          </SheetTrigger>
          <SheetContent side={side} size={size}>
            <SheetHeader>
              <SheetTitle>Daily digest</SheetTitle>
              <SheetDescription>Reads your inbox at 8:00 and sends a summary to #general.</SheetDescription>
            </SheetHeader>
            <SheetBody>
              <div className="flex flex-col gap-4 pb-2">
                <Field label="Name" htmlFor={`${id}-n`}>
                  <input id={`${id}-n`} className="input h-9" defaultValue="Daily digest" />
                </Field>
                <Field label="Instructions" htmlFor={`${id}-i`}>
                  <textarea id={`${id}-i`} className="input min-h-20 resize-y" defaultValue="Summarise unread mail from customers. Skip newsletters. Keep it under ten lines." />
                </Field>
                {long && (
                  <section aria-label="Activity" className="flex flex-col">
                    <h3 className="mb-1 text-[13px] font-medium text-foreground-2">Activity</h3>
                    {ACTIVITY.map((a, i) => (
                      <div key={i} className="flex items-baseline gap-2 border-b border-border-faint py-2 text-sm last:border-0">
                        <span className="min-w-0 flex-1 truncate">
                          <span className="font-medium">{a.who}</span> <span className="text-muted-foreground">{a.what}</span>
                        </span>
                        <span className="shrink-0 font-mono text-xs text-tertiary">{a.when}</span>
                      </div>
                    ))}
                  </section>
                )}
              </div>
            </SheetBody>
            <SheetFooter>
              <SheetClose asChild>
                <Button variant="outline">Cancel</Button>
              </SheetClose>
              <SheetClose asChild>
                <Button>Save changes</Button>
              </SheetClose>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      </Stage>
    </div>
  );
}

// ---------------------------------------------------------------- drawer

function BudgetDrawer({ dismissible = true }: { dismissible?: boolean }) {
  const [budget, setBudget] = useState(12);
  return (
    <Drawer dismissible={dismissible}>
      <DrawerTrigger asChild>
        <Button variant="outline">{dismissible ? "Open drawer" : "Locked drawer"}</Button>
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>Daily run budget</DrawerTitle>
          <DrawerDescription>{dismissible ? "Drag down, press Esc or tap outside to close." : "Not dismissible: drag resists, use the buttons."}</DrawerDescription>
        </DrawerHeader>
        <DrawerBody>
          <div className="flex items-center justify-center gap-6 py-4">
            <Button variant="outline" size="icon" aria-label="Lower the budget" onClick={() => setBudget((b) => Math.max(1, b - 1))} disabled={budget <= 1}>
              <Minus />
            </Button>
            <div className="text-center" aria-live="polite">
              <div className="font-mono text-5xl font-medium tracking-tight tabular-nums">${budget}</div>
              <div className="mt-1 text-xs text-muted-foreground uppercase">per day</div>
            </div>
            <Button variant="outline" size="icon" aria-label="Raise the budget" onClick={() => setBudget((b) => Math.min(99, b + 1))} disabled={budget >= 99}>
              <Plus />
            </Button>
          </div>
        </DrawerBody>
        <DrawerFooter>
          <DrawerClose asChild>
            <Button>Set budget</Button>
          </DrawerClose>
          <DrawerClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}

function SnapDrawer() {
  const [snap, setSnap] = useState<number | null>(0.45);
  return (
    <Drawer snapPoints={[0.45, 0.92]} activeSnapPoint={snap} setActiveSnapPoint={setSnap}>
      <DrawerTrigger asChild>
        <Button variant="outline">Snap points</Button>
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>Recent runs</DrawerTitle>
          <DrawerDescription>
            {snap === 0.92 ? "Full height. Flick down to go back to half." : "Half open. Drag up for the full list."}
          </DrawerDescription>
        </DrawerHeader>
        <DrawerBody>
          <ul className="flex flex-col">
            {ACTIVITY.map((a, i) => (
              <li key={i} className="flex items-baseline gap-2 border-b border-border-faint py-2.5 text-sm last:border-0">
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{a.who}</span> <span className="text-muted-foreground">{a.what}</span>
                </span>
                <span className="shrink-0 font-mono text-xs text-tertiary">{a.when}</span>
              </li>
            ))}
          </ul>
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
}

function LongDrawer() {
  return (
    <Drawer>
      <DrawerTrigger asChild>
        <Button variant="outline">Long content</Button>
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>What's new in shipwith</DrawerTitle>
          <DrawerDescription>The list scrolls; drag the handle to close.</DrawerDescription>
        </DrawerHeader>
        <DrawerBody>
          <div className="flex flex-col gap-4 pb-4 text-sm">
            {[...NOTES, ...NOTES].map(([title, body], i) => (
              <section key={i}>
                <h3 className="font-medium">{title}</h3>
                <p className="mt-0.5 text-muted-foreground">{body}</p>
              </section>
            ))}
          </div>
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
}

function RightDrawer() {
  return (
    <Drawer side="right">
      <DrawerTrigger asChild>
        <Button variant="outline">Right side</Button>
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader className="pt-5 text-left">
          <DrawerTitle>Filters</DrawerTitle>
          <DrawerDescription>Drag right to dismiss.</DrawerDescription>
        </DrawerHeader>
        <DrawerBody>
          <div className="flex flex-col gap-1">
            {["Running", "Needs you", "Done", "Failed", "Paused"].map((s) => (
              <label key={s} className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-accent">
                <input type="checkbox" defaultChecked={s !== "Paused"} className="size-4 accent-current" />
                {s}
              </label>
            ))}
          </div>
        </DrawerBody>
        <DrawerFooter>
          <DrawerClose asChild>
            <Button>Apply</Button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}

function ScaleDrawerDemo() {
  return (
    <DrawerWrapper className="w-full bg-background">
      <div className="flex flex-col gap-3 rounded-xl bg-card p-4">
        <div className="flex items-center gap-2">
          <Logo size={22} />
          <span className="text-sm font-medium">Workspace</span>
        </div>
        <div className="grid grid-cols-3 gap-2" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-10 rounded-lg bg-elevated" />
          ))}
        </div>
        <Drawer scaleBackground>
          <DrawerTrigger asChild>
            <Button variant="outline" size="sm" className="self-start">
              Scale background
            </Button>
          </DrawerTrigger>
          <DrawerContent>
            <DrawerHeader>
              <DrawerTitle>The page steps back</DrawerTitle>
              <DrawerDescription>This card scales back while the drawer is open (off by default; no scaling under reduced motion).</DrawerDescription>
            </DrawerHeader>
            <DrawerFooter>
              <DrawerClose asChild>
                <Button>Close</Button>
              </DrawerClose>
            </DrawerFooter>
          </DrawerContent>
        </Drawer>
      </div>
    </DrawerWrapper>
  );
}

function DrawerDemo() {
  return (
    <Variants cols={3}>
      <Variant label="Bottom (default)">
        <BudgetDrawer />
      </Variant>
      <Variant label="Snap points">
        <SnapDrawer />
      </Variant>
      <Variant label="Long content">
        <LongDrawer />
      </Variant>
      <Variant label="Side right">
        <RightDrawer />
      </Variant>
      <Variant label="Dismissible off">
        <BudgetDrawer dismissible={false} />
      </Variant>
      <Variant label="Scale background">
        <ScaleDrawerDemo />
      </Variant>
    </Variants>
  );
}

// ---------------------------------------------------------------- popover

function InstallNotesPopover() {
  const id = useId();
  const rows = [
    ["Token", "env:SHIPWITH_TOKEN"],
    ["Workspace", "northwind"],
    ["Scope", "repo:read"],
    ["Region", "auto"],
  ] as const;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline">Open popover</Button>
      </PopoverTrigger>
      <PopoverContent className="w-80">
        <PopoverHeader>
          <PopoverTitle>Install notes</PopoverTitle>
          <PopoverDescription>What the CLI reads when it links this repo.</PopoverDescription>
        </PopoverHeader>
        <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <label htmlFor={`${id}-${label}`} className="text-[13px] text-muted-foreground">
                {label}
              </label>
              <input id={`${id}-${label}`} className="input h-8 min-w-0 font-mono text-[13px]" defaultValue={value} spellCheck={false} />
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function SidePopovers() {
  const [align, setAlign] = useState<"start" | "center" | "end">("center");
  return (
    <div className="flex flex-col gap-3">
      <Segmented value={align} options={["start", "center", "end"] as const} onChange={setAlign} className="max-w-xs" />
      <div className="flex flex-wrap gap-2">
        {(["top", "right", "bottom", "left"] as const).map((side) => (
          <Popover key={side}>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="capitalize">
                {side}
              </Button>
            </PopoverTrigger>
            <PopoverContent side={side} align={align} className="w-56">
              <p className="text-[13px] text-muted-foreground">
                Opens on the <span className="text-foreground">{side}</span>, aligned to the <span className="text-foreground">{align}</span>. Flips when there's no room.
              </p>
              <PopoverArrow />
            </PopoverContent>
          </Popover>
        ))}
      </div>
    </div>
  );
}

function ClosablePopover() {
  const [on, setOn] = useState(false);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline">
          <Bell />
          Notifications
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 pr-10">
        <PopoverHeader>
          <PopoverTitle>Get a ping when a run fails?</PopoverTitle>
          <PopoverDescription>{on ? "On. Failed runs land in Needs you and on your phone." : "Failed runs show in the inbox either way."}</PopoverDescription>
        </PopoverHeader>
        <div className="flex gap-2">
          <PopoverClose asChild>
            <Button size="sm" onClick={() => setOn(true)}>
              {on ? "Keep on" : "Turn on"}
            </Button>
          </PopoverClose>
          <PopoverClose asChild>
            <Button size="sm" variant="ghost" onClick={() => setOn(false)}>
              {on ? "Turn off" : "Not now"}
            </Button>
          </PopoverClose>
        </div>
        <PopoverClose aria-label="Close" className="absolute top-2.5 right-2.5 inline-flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground">
          <X size={14} weight="bold" />
        </PopoverClose>
      </PopoverContent>
    </Popover>
  );
}

function PopoverDemo() {
  return (
    <Variants cols={3}>
      <Variant label="Form">
        <InstallNotesPopover />
      </Variant>
      <Variant label="Sides · alignment · arrow">
        <SidePopovers />
      </Variant>
      <Variant label="Close button">
        <ClosablePopover />
      </Variant>
    </Variants>
  );
}

// ---------------------------------------------------------------- hover card

function ProfileCard() {
  const [following, setFollowing] = useState(false);
  const [summary, setSummary] = useState<"idle" | "loading" | "done">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const summarise = () => {
    setSummary("loading");
    timer.current = window.setTimeout(() => setSummary("done"), 900);
  };
  return (
    <HoverCard>
      <HoverCardTrigger asChild>
        <a href="#kobra-hover-card" className="rounded-sm text-sm font-medium text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground">
          @shipwith
        </a>
      </HoverCardTrigger>
      <HoverCardContent className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <Logo size={48} />
          <Button size="sm" variant={following ? "outline" : "default"} aria-pressed={following} onClick={() => setFollowing((f) => !f)}>
            {following ? "Following" : "Follow"}
          </Button>
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <span className="truncate font-medium">shipwith</span>
            <SealCheck size={16} weight="fill" className="shrink-0 text-info" aria-label="Verified" />
          </div>
          <div className="truncate text-[13px] text-muted-foreground">@shipwith</div>
        </div>
        <p className="text-[13px] text-foreground-2">Agents that keep working when you close the laptop.</p>
        <div className="flex gap-4 text-[13px]">
          <span>
            <span className="font-medium tabular-nums">48</span> <span className="text-muted-foreground">Following</span>
          </span>
          <span>
            <span className="font-medium tabular-nums">{following ? "3,215" : "3,214"}</span> <span className="text-muted-foreground">Followers</span>
          </span>
        </div>
        <div aria-live="polite">
          {summary === "done" ? (
            <p className="rounded-lg bg-muted px-3 py-2 text-[13px] text-foreground-2">Posts weekly about agents in production: release notes, run receipts and the odd migration story.</p>
          ) : (
            <Button variant="outline" size="sm" className="w-full" onClick={summarise} loading={summary === "loading"} loadingText="Summarising…">
              <Sparkles />
              Profile summary
            </Button>
          )}
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}

function PersonCard() {
  const p = PEOPLE[2]!;
  return (
    <p className="max-w-sm text-sm text-muted-foreground">
      Reviewed by{" "}
      <HoverCard openDelay={150}>
        <HoverCardTrigger asChild>
          <a href="#kobra-hover-card" className="rounded-sm font-medium text-foreground underline decoration-border-strong underline-offset-4">
            {p.name}
          </a>
        </HoverCardTrigger>
        <HoverCardContent side="top" className="flex w-64 items-center gap-3">
          <img src={p.photo} alt="" width={40} height={40} className="size-10 shrink-0 rounded-full bg-muted object-cover" />
          <div className="min-w-0">
            <div className="truncate font-medium text-foreground">{p.name}</div>
            <div className="truncate text-[13px] text-muted-foreground" title="Platform engineering, infrastructure and the deploy pipeline">
              Platform engineering, infrastructure and the deploy pipeline
            </div>
          </div>
        </HoverCardContent>
      </HoverCard>{" "}
      before the merge. Faster open delay, opens above.
    </p>
  );
}

function HoverCardDemo() {
  return (
    <Variants cols={2}>
      <Variant label="Profile (hover, focus or tap)">
        <Stage minHeight={120} className="bg-transparent p-0 sm:p-0">
          <ProfileCard />
        </Stage>
      </Variant>
      <Variant label="Inline · side top · long text">
        <PersonCard />
      </Variant>
    </Variants>
  );
}

// ---------------------------------------------------------------- tooltip

const TOOLBAR = [
  { label: "Search", icon: Search, keys: "mod+K" },
  { label: "Inbox", icon: Mail },
  { label: "Notifications", icon: Bell },
  { label: "Bookmarks", icon: Bookmark },
  { label: "Favourites", icon: Star },
  { label: "Settings", icon: Settings, keys: "mod+," },
];

function TooltipDemo() {
  const [align, setAlign] = useState<"start" | "center" | "end">("center");
  const [saved, setSaved] = useState(false);
  return (
    <TooltipProvider>
      <Variants cols={2}>
        <Variant label="Label · shortcut">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline">Click me</Button>
            </TooltipTrigger>
            <TooltipContent>Add to library</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" onClick={() => setSaved(true)}>
                {saved ? "Saved" : "Save"}
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              Save
              <TooltipShortcut keys="mod+S" />
            </TooltipContent>
          </Tooltip>
        </Variant>
        <Variant label="Toolbar (instant between triggers)">
          <div role="toolbar" aria-label="Quick actions" className="flex items-center rounded-full border border-border bg-muted/40 p-1">
            {TOOLBAR.map(({ label, icon: Icon, keys }) => (
              <Tooltip key={label}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={label}
                    data-sound="tap"
                    className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none data-[state=delayed-open]:bg-accent data-[state=instant-open]:bg-accent"
                  >
                    <Icon size={16} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  {label}
                  {keys && <TooltipShortcut keys={keys} />}
                </TooltipContent>
              </Tooltip>
            ))}
          </div>
        </Variant>
        <Variant label="Sides · alignment · arrow">
          <div className="flex flex-col gap-3">
            <Segmented value={align} options={["start", "center", "end"] as const} onChange={setAlign} className="max-w-xs" />
            <div className="flex flex-wrap gap-2">
              {(["top", "right", "bottom", "left"] as const).map((side) => (
                <Tooltip key={side}>
                  <TooltipTrigger asChild>
                    <Button variant="outline" size="sm" className="capitalize">
                      {side}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side={side} align={align} arrow>
                    On the {side}, {align}
                  </TooltipContent>
                </Tooltip>
              ))}
            </div>
          </div>
        </Variant>
        <Variant label="Disabled trigger · long text">
          <Tooltip>
            <TooltipTrigger asChild>
              {/* Disabled buttons get no pointer events, so the tooltip hangs off a focusable wrapper. */}
              <span tabIndex={0} className="inline-flex rounded-full">
                <Button variant="outline" disabled className="pointer-events-none">
                  Publish
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>Drafts can't be published</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost">Why so long?</Button>
            </TooltipTrigger>
            <TooltipContent>Tooltips wrap at 16rem, so a longer hint like this one stays readable instead of running off the screen.</TooltipContent>
          </Tooltip>
        </Variant>
      </Variants>
    </TooltipProvider>
  );
}

// ---------------------------------------------------------------- dropdown menu

type Model = { id: string; label: string; emoji: string };
const MODELS: Model[] = [
  { id: "anthropic/claude-opus-5.5", label: "Claude Opus 5.5", emoji: "✳️" },
  { id: "openai/gpt-6", label: "GPT-6", emoji: "◯" },
  { id: "google/gemini-3-flash", label: "Gemini 3 Flash", emoji: "✦" },
  { id: "deepseek/deepseek-v4", label: "DeepSeek V4", emoji: "🐋" },
];
const OPEN_WEIGHTS: Model[] = [
  { id: "meta/llama-5-70b", label: "Llama 5 70B", emoji: "🦙" },
  { id: "mistral/mistral-large-3", label: "Mistral Large 3", emoji: "🌬️" },
  { id: "qwen/qwen-4-coder", label: "Qwen 4 Coder", emoji: "🐉" },
];
const MEDIA: Model[] = [
  { id: "google/imagen-5", label: "Imagen 5", emoji: "🖼️" },
  { id: "openai/sora-3", label: "Sora 3", emoji: "🎬" },
  { id: "google/veo-4", label: "Veo 4", emoji: "🎬" },
];
const ALL_MODELS = [...MODELS, ...OPEN_WEIGHTS, ...MEDIA];

function ModelRows({ models, multi, selected, toggle }: { models: Model[]; multi: boolean; selected: string[]; toggle: (id: string, on: boolean) => void }) {
  const markSize = 18;
  if (multi) {
    return models.map((m) => (
      <DropdownMenuCheckboxItem
        key={m.id}
        checked={selected.includes(m.id)}
        onCheckedChange={(on) => toggle(m.id, on)}
        // Keep the menu open while picking several.
        onSelect={(e) => e.preventDefault()}
      >
        <ModelMark model={m.id} emoji={m.emoji} size={markSize} />
        <span className="min-w-0 truncate">{m.label}</span>
      </DropdownMenuCheckboxItem>
    ));
  }
  return models.map((m) => (
    <DropdownMenuRadioItem key={m.id} value={m.id}>
      <ModelMark model={m.id} emoji={m.emoji} size={markSize} />
      <span className="min-w-0 truncate">{m.label}</span>
    </DropdownMenuRadioItem>
  ));
}

function DropdownMenuDemo() {
  const [size, setSize] = useState<"Default" | "Small">("Default");
  const [multi, setMulti] = useState(true);
  const [selected, setSelected] = useState<string[]>([MODELS[0]!.id, MODELS[1]!.id]);
  const toggle = (id: string, on: boolean) => setSelected((s) => (on ? [...s.filter((x) => x !== id), id] : s.filter((x) => x !== id)));
  const picked = selected.map((id) => ALL_MODELS.find((m) => m.id === id)!).filter(Boolean);
  const label = picked.length === 0 ? "Choose a model" : picked.length === 1 ? picked[0]!.label : `${picked.length} models`;

  const section = (models: Model[]) =>
    multi ? (
      <ModelRows models={models} multi selected={selected} toggle={toggle} />
    ) : (
      <DropdownMenuRadioGroup value={selected[0] ?? ""} onValueChange={(v) => setSelected([v])}>
        <ModelRows models={models} multi={false} selected={selected} toggle={toggle} />
      </DropdownMenuRadioGroup>
    );

  return (
    <div className="flex flex-col gap-4">
      <Controls>
        <Segmented value={size} options={["Default", "Small"] as const} onChange={setSize} />
        <Toggle
          label="Multi-select"
          checked={multi}
          onChange={(on) => {
            setMulti(on);
            if (!on) setSelected((s) => s.slice(0, 1));
          }}
        />
      </Controls>
      <Stage minHeight={220} className="items-start">
        <DropdownMenu size={size === "Small" ? "small" : "default"}>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="max-w-full pr-3 pl-2.5">
              <span className="flex shrink-0 -space-x-1.5" aria-hidden>
                {picked.length ? (
                  picked.slice(0, 3).map((m) => (
                    <span key={m.id} className="rounded-lg ring-2 ring-background">
                      <ModelMark model={m.id} emoji={m.emoji} size={20} />
                    </span>
                  ))
                ) : (
                  <span className="size-5 rounded-lg border border-dashed border-strong" />
                )}
              </span>
              <span className="min-w-0 truncate">{label}</span>
              <ChevronsUpDown className="text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-64">
            <DropdownMenuLabel>{multi ? "Compare models" : "Model"}</DropdownMenuLabel>
            <DropdownMenuGroup>{section(MODELS)}</DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Open weights</DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-56">{section(OPEN_WEIGHTS)}</DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Media</DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-56">
                <DropdownMenuLabel>Images and video</DropdownMenuLabel>
                {section(MEDIA)}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuItem>
              <Settings />
              Model settings
              <DropdownMenuShortcut keys="mod+," />
            </DropdownMenuItem>
            <DropdownMenuItem disabled>
              <ArrowsLeftRight />
              Compare side by side
              <DropdownMenuShortcut keys="mod+shift+C" />
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => setSelected([])} disabled={selected.length === 0}>
              <Trash2 />
              Clear selection
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </Stage>
    </div>
  );
}

// ---------------------------------------------------------------- context menu

function ContextMenuDemo() {
  const [bookmarks, setBookmarks] = useState(true);
  const [fullUrls, setFullUrls] = useState(false);
  const [person, setPerson] = useState(PEOPLE[0]!.name);
  const [last, setLast] = useState<string | null>(null);
  return (
    <Stage minHeight={220} className="flex-col gap-3">
      <ContextMenu>
        <ContextMenuTrigger
          tabIndex={0}
          className="flex h-32 w-full max-w-72 items-center justify-center rounded-lg border border-dashed border-strong px-4 text-center text-sm text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none"
        >
          Right click here
          <span className="sr-only"> (long-press on touch; with the keyboard, focus it and press Shift+F10 or the Menu key)</span>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onSelect={() => setLast("Back")}>
            Back
            <ContextMenuShortcut keys="mod+[" />
          </ContextMenuItem>
          <ContextMenuItem disabled>
            Forward
            <ContextMenuShortcut keys="mod+]" />
          </ContextMenuItem>
          <ContextMenuItem onSelect={() => setLast("Reload")}>
            Reload
            <ContextMenuShortcut keys="mod+R" />
          </ContextMenuItem>
          <ContextMenuSub>
            <ContextMenuSubTrigger>More Tools</ContextMenuSubTrigger>
            <ContextMenuSubContent className="w-52">
              <ContextMenuItem onSelect={() => setLast("Save page as")}>
                Save page as…
                <ContextMenuShortcut keys="mod+S" />
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => setLast("Create shortcut")}>Create shortcut…</ContextMenuItem>
              <ContextMenuItem onSelect={() => setLast("Name window")}>Name window…</ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem onSelect={() => setLast("Developer tools")}>Developer tools</ContextMenuItem>
              <ContextMenuItem variant="destructive" onSelect={() => setLast("Clear site data")}>
                Clear site data
              </ContextMenuItem>
            </ContextMenuSubContent>
          </ContextMenuSub>
          <ContextMenuSeparator />
          <ContextMenuCheckboxItem checked={bookmarks} onCheckedChange={setBookmarks}>
            Show Bookmarks
          </ContextMenuCheckboxItem>
          <ContextMenuCheckboxItem checked={fullUrls} onCheckedChange={setFullUrls}>
            Show Full URLs
          </ContextMenuCheckboxItem>
          <ContextMenuSeparator />
          <ContextMenuLabel>People</ContextMenuLabel>
          <ContextMenuRadioGroup value={person} onValueChange={setPerson}>
            {PEOPLE.slice(0, 2).map((p) => (
              <ContextMenuRadioItem key={p.name} value={p.name}>
                {p.name}
              </ContextMenuRadioItem>
            ))}
          </ContextMenuRadioGroup>
        </ContextMenuContent>
      </ContextMenu>
      <p aria-live="polite" className="text-center text-[12.5px] text-muted-foreground">
        {last ? `Last action: ${last}` : "Nothing chosen yet"} · Bookmarks {bookmarks ? "shown" : "hidden"} · {person}
      </p>
    </Stage>
  );
}

// ---------------------------------------------------------------- demos

export const demos: KobraDemo[] = [
  {
    slug: "dialog",
    name: "Dialog",
    category: "Overlays",
    description: "A modal window over the current page, and the alert dialog that confirms.",
    differences:
      "Built on Radix Dialog / AlertDialog instead of Base UI. Multi-step flows use DialogSteps + DialogStep (with useDialogSteps) inside the dialog; `multiStep` turns their slide and height animation on or off. Phones get a bottom sheet. Copy and flows are ours.",
    render: () => <DialogDemo />,
  },
  {
    slug: "sheet",
    name: "Sheet",
    category: "Overlays",
    description: "A dialog that enters from an edge.",
    differences:
      "Radix Dialog instead of Base UI. Adds a `size` scale (sm–full) and a scrolling SheetBody part (nine parts rather than eight). The panel floats 8px in from the edge as a rounded-2xl sheet, per our design system.",
    render: () => <SheetDemo />,
  },
  {
    slug: "drawer",
    name: "Drawer",
    category: "Overlays",
    description: "A panel that slides from an edge, built on Vaul.",
    differences:
      "Not Vaul: our own drag (pointer events, flick velocity, rubber-band) on Radix Dialog, so no new dependency. Bottom and right sides only. On touch, a scrolling list keeps its own gestures, so you drag from the handle or header there. The page scale needs the DrawerWrapper.",
    render: () => <DrawerDemo />,
  },
  {
    slug: "popover",
    name: "Popover",
    category: "Overlays",
    description: "Floating content anchored to a trigger.",
    differences: "Radix Popover instead of Base UI; `modal` defaults to false (Radix's default) so the page keeps scrolling. Adds PopoverAnchor. The arrow carries the panel's hairline.",
    render: () => <PopoverDemo />,
  },
  {
    slug: "hover-card",
    name: "Hover Card",
    category: "Overlays",
    description: "Rich content revealed on hover.",
    differences: "Radix HoverCard instead of Base UI Preview Card. A tap toggles it on touch screens. Profile is ours (the shipwith mark, not a person).",
    render: () => <HoverCardDemo />,
  },
  {
    slug: "tooltip",
    name: "Tooltip",
    category: "Overlays",
    description: "A concise label shown on hover or focus.",
    differences: "Radix Tooltip instead of Base UI. Long-press shows it on touch. Phosphor icons in the toolbar; shortcuts follow the platform (⌘ or Ctrl).",
    render: () => <TooltipDemo />,
  },
  {
    slug: "dropdown-menu",
    name: "Dropdown Menu",
    category: "Overlays",
    description: "A menu opened from a trigger.",
    differences:
      "Radix DropdownMenu instead of Base UI. Model marks come from our Brand set (vendors without a mark show an emoji tile). Multi-select is a demo switch between checkbox and radio items, not a component prop.",
    render: () => <DropdownMenuDemo />,
  },
  {
    slug: "context-menu",
    name: "Context Menu",
    category: "Overlays",
    description: "Actions opened from a secondary click.",
    differences: "Radix ContextMenu instead of Base UI (long-press on touch comes with it). Shares its row styles with Dropdown Menu.",
    render: () => <ContextMenuDemo />,
  },
];
