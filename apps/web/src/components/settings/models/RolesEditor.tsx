// Settings → Models → Roles (03-connect-ux.md §5): who writes specs, who reviews, who builds. Each
// role is a vertical chain of links (connection · model · effort, edited in the shared model
// picker), reordered by dragging the grip or with the arrow keys on it, with "+ Add fallback" and
// the usage-limit policy below. A "Defaults" badge marks roles nobody has edited; any edit pins
// them. Every change saves at once.
import { useState, type DragEvent, type KeyboardEvent } from "react";
import type { ModelSelection, RoleId, RolePolicy } from "@shipwith/core";
import { GripVertical, X } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { api, type EffectiveRole } from "../../../lib/api";
import { useRoles } from "../../../lib/connections";
import { toast } from "../../../lib/store";
import { ModelPicker } from "../../chat/ModelPicker/ModelPicker";
import { usePickerSources } from "../../chat/ModelPicker/usePickerSources";
import { Segmented } from "../../ui";
import { addLink, moveLink, policyText, removeLink, replaceLink, ROLES, skipLabel } from "./roles.logic";

export function RolesEditor({ projectId = null }: { projectId?: string | null }) {
  const { roles, error, replace } = useRoles(projectId);
  const picker = usePickerSources();
  if (error) return <p className="text-[13.5px] text-destructive">{error}</p>;
  if (!roles) return <div className="h-48 animate-pulse rounded-2xl bg-card" />;
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-muted-foreground">Each role tries its first link; when a link hits its usage limit or signs out, work continues on the next one with a handoff.</p>
      {ROLES.map((meta) => {
        const role = roles.find((r) => r.role === meta.id);
        return role ? <RoleCard key={meta.id} role={role} label={meta.label} defaults={meta.defaults} projectId={projectId} picker={picker} onSaved={replace} /> : null;
      })}
    </div>
  );
}

function RoleCard({ role, label, defaults, projectId, picker, onSaved }: { role: EffectiveRole; label: string; defaults: string; projectId: string | null; picker: ReturnType<typeof usePickerSources>; onSaved: (r: EffectiveRole) => void }) {
  const [saving, setSaving] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const now = Date.now();
  const save = async (chain: ModelSelection[], policy: RolePolicy = role.policy) => {
    setSaving(true);
    // Shown at once; the server's answer (with each link's state) replaces it.
    onSaved({ ...role, chain, policy, source: projectId ? "project" : "account", links: chain.map((link, index) => role.links.find((l) => l.link.connectionId === link.connectionId && l.link.model === link.model) ?? { index, link, skip: null }) });
    try {
      onSaved((await api.setRole(role.role as RoleId, { chain, policy }, projectId)).role);
    } catch (e) {
      onSaved(role);
      toast((e as Error).message, "err");
    } finally {
      setSaving(false);
    }
  };
  const onGripKey = (i: number) => (e: KeyboardEvent) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const to = i + (e.key === "ArrowUp" ? -1 : 1);
    if (to < 0 || to >= role.chain.length) return;
    void save(moveLink(role.chain, i, to));
    // Keep focus on the moved link's grip.
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-grip="${role.role}-${to}"]`)?.focus());
  };

  return (
    <section className="space-y-3 rounded-2xl bg-card p-4" aria-label={label}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[14.5px] font-medium">{label}</h3>
        {role.source === "default" ? (
          <Badge variant="secondary" title={defaults}>
            Defaults
          </Badge>
        ) : role.source === "project" ? (
          <Badge variant="outline">This project</Badge>
        ) : null}
        {saving && <span className="text-[12px] text-muted-foreground">Saving…</span>}
      </div>
      {role.source === "default" && <p className="-mt-1.5 text-[12.5px] text-muted-foreground">{defaults}</p>}

      <ol className="space-y-1.5">
        {role.chain.map((link, i) => {
          const why = skipLabel(role.links[i], now);
          return (
            <li
              key={`${link.connectionId}|${link.model}|${i}`}
              onDragOver={(e: DragEvent) => drag !== null && e.preventDefault()}
              onDrop={(e: DragEvent) => {
                e.preventDefault();
                if (drag !== null && drag !== i) void save(moveLink(role.chain, drag, i));
                setDrag(null);
              }}
              className={cn("flex items-center gap-1.5 rounded-xl bg-background py-1 pr-1 pl-1 ring-1 ring-border", drag === i && "opacity-50")}
            >
              <button
                type="button"
                draggable
                data-grip={`${role.role}-${i}`}
                onDragStart={(e) => {
                  setDrag(i);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => setDrag(null)}
                onKeyDown={onGripKey(i)}
                aria-label={`Link ${i + 1}: move with the arrow keys`}
                className="flex h-8 w-6 shrink-0 cursor-grab items-center justify-center rounded-md text-muted-foreground hover:bg-muted active:cursor-grabbing"
              >
                <GripVertical size={14} />
              </button>
              <span className="w-4 shrink-0 text-center text-[12px] text-muted-foreground tabular-nums">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <ModelPicker variant="field" side="bottom" align="start" traits sources={picker.sources} loading={picker.loading} failed={picker.failed} value={[link]} onChange={([next]) => next && save(replaceLink(role.chain, i, next))} />
              </span>
              {why && <span className="hidden shrink-0 rounded-full bg-flare-subtle px-2 py-0.5 text-[11.5px] font-medium text-flare sm:inline">{why}</span>}
              <Button variant="ghost" size="icon-sm" className="shrink-0 text-muted-foreground" onClick={() => save(removeLink(role.chain, i))} aria-label={`Remove link ${i + 1}`}>
                <X />
              </Button>
            </li>
          );
        })}
      </ol>
      {role.chain.length === 0 && <p className="text-[13px] text-muted-foreground">Nothing can do this yet. Add a link, or connect a model that fits.</p>}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <ModelPicker variant="field" side="bottom" align="start" sources={picker.sources} loading={picker.loading} failed={picker.failed} value={[]} placeholder={role.chain.length ? "+ Add fallback" : "+ Add a link"} onChange={([next]) => next && save(addLink(role.chain, next))} />
        {role.chain.length > 1 && <Policy policy={role.policy} onChange={(p) => save(role.chain, p)} />}
      </div>
    </section>
  );
}

function Policy({ policy, onChange }: { policy: RolePolicy; onChange: (p: RolePolicy) => void }) {
  const [minutes, setMinutes] = useState(String(policy.maxWaitMin));
  return (
    <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground" title={policyText(policy)}>
      <span>At a usage limit:</span>
      <Segmented label="At a usage limit" value={policy.onUsageLimit === "failover" ? "Fail over" : "Wait"} options={["Fail over", "Wait"] as const} onChange={(v) => onChange({ ...policy, onUsageLimit: v === "Fail over" ? "failover" : "wait" })} />
      {policy.onUsageLimit === "wait" && (
        <label className="flex items-center gap-1.5">
          up to
          <Input
            type="number"
            min={1}
            max={1440}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            onBlur={() => {
              const n = Math.max(1, Math.min(1440, Math.round(Number(minutes) || policy.maxWaitMin)));
              setMinutes(String(n));
              if (n !== policy.maxWaitMin) onChange({ ...policy, maxWaitMin: n });
            }}
            className="h-7 w-16 text-[12.5px]"
            aria-label="Minutes to wait"
          />
          min
        </label>
      )}
    </div>
  );
}
