// Settings → Models (03-connect-ux.md §1): Connections (list and detail), Roles and Usage, plus
// the add wizard, each at its own URL under /app/settings/models.
import { cn } from "@/lib/utils";
import { AddConnectionWizard } from "./AddConnectionWizard";
import { Connections } from "./Connections";
import { RolesEditor } from "./RolesEditor";
import { UsageView } from "./UsageView";

const TABS = [
  { id: "connections", label: "Connections", path: "/app/settings/models" },
  { id: "roles", label: "Roles", path: "/app/settings/models/roles" },
  { id: "usage", label: "Usage", path: "/app/settings/models/usage" },
] as const;

/** `sub`: a connection id, "roles", "usage", "new", or null (the list). */
export function ModelsSection({ sub, go }: { sub: string | null; go: (path: string) => void }) {
  if (sub === "new") return <AddConnectionWizard go={go} initialSource={new URLSearchParams(location.search).get("source")} />;
  const tab = sub === "roles" || sub === "usage" ? sub : "connections";
  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Models" className="flex gap-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => go(t.path)}
            className={cn("h-8 shrink-0 rounded-lg px-3 text-[13.5px] font-medium transition-colors", tab === t.id ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === "roles" ? <RolesEditor /> : tab === "usage" ? <UsageView /> : <Connections selectedId={sub} go={go} />}
    </div>
  );
}
