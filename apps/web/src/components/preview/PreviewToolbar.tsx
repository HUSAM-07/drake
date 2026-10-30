// The preview panel's toolbar: history, the address (shown as localhost:<port>), device sizes,
// open in a new tab and screenshot.
import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Camera, ExternalLink, Laptop, Loader2, Monitor, RefreshCw, RotateDevice, Smartphone, Tablet } from "@/components/icons";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DEVICES, parseAddress, previewLabel, type Device, type PreviewTarget } from "../../lib/preview";
import { toast } from "../../lib/store";

const DEVICE_ICON = { desktop: Monitor, laptop: Laptop, tablet: Tablet, phone: Smartphone } as const;

function ToolButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button className="btn btn-ghost size-8 shrink-0 p-0" onClick={onClick} disabled={disabled} aria-label={label}>
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

export function PreviewToolbar({
  current,
  canBack,
  canForward,
  loading,
  shooting,
  device,
  rotated,
  onBack,
  onForward,
  onReload,
  onOpen,
  onNewTab,
  onDevice,
  onRotate,
  onScreenshot,
}: {
  current: PreviewTarget | null;
  canBack: boolean;
  canForward: boolean;
  loading: boolean;
  shooting: boolean;
  device: Device;
  rotated: boolean;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onOpen: (t: PreviewTarget) => void;
  onNewTab: () => void;
  onDevice: (d: Device["id"]) => void;
  onRotate: () => void;
  onScreenshot: () => void;
}) {
  const [address, setAddress] = useState(current ? previewLabel(current) : "");
  useEffect(() => setAddress(current ? previewLabel(current) : ""), [current]);
  const submit = () => {
    const t = parseAddress(address, current);
    if (t) onOpen(t);
    else toast("Type a port on the computer, like localhost:5173 or /about", "err");
  };
  const DeviceIcon = DEVICE_ICON[device.id];
  return (
    // Narrow (the panel beside a chat): the address gets its own row above the controls. Wide: one row.
    <div className="@container shrink-0 border-b border-border px-2 py-1.5">
      <div className="flex flex-wrap items-center gap-1">
        <ToolButton label="Back" onClick={onBack} disabled={!canBack}>
          <ArrowLeft size={15} />
        </ToolButton>
        <ToolButton label="Forward" onClick={onForward} disabled={!canForward}>
          <ArrowRight size={15} />
        </ToolButton>
        <ToolButton label="Reload" onClick={onReload} disabled={!current}>
          {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
        </ToolButton>
        <span className="flex-1 @lg:hidden" />
        <form
          className="order-first basis-full pb-1 @lg:order-none @lg:basis-auto @lg:flex-1 @lg:pb-0"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input
            className="h-8 w-full rounded-lg bg-muted px-3 font-mono text-[12.5px] outline-none placeholder:text-tertiary focus:ring-2 focus:ring-ring"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            placeholder="localhost:5173"
            aria-label="Preview address"
            spellCheck={false}
            autoCapitalize="off"
          />
        </form>
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <button className="btn btn-ghost h-8 shrink-0 gap-1.5 px-2 text-[12.5px]" aria-label={`Device size: ${device.label}`}>
                  <DeviceIcon size={15} />
                  <span className="tabular-nums">{device.label}</span>
                </button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent side="bottom">Device size</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end" className="min-w-40">
            <DropdownMenuRadioGroup value={device.id} onValueChange={(v) => onDevice(v as Device["id"])}>
              {DEVICES.map((d) => {
                const Icon = DEVICE_ICON[d.id];
                return (
                  <DropdownMenuRadioItem key={d.id} value={d.id} className="gap-2">
                    <Icon size={15} />
                    <span className="flex-1">{d.width ? `${d.width} × ${d.height}` : "Desktop"}</span>
                  </DropdownMenuRadioItem>
                );
              })}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <ToolButton label={rotated ? "Portrait" : "Landscape"} onClick={onRotate} disabled={!device.width}>
          <RotateDevice size={15} />
        </ToolButton>
        <ToolButton label="Open in a new tab" onClick={onNewTab} disabled={!current}>
          <ExternalLink size={15} />
        </ToolButton>
        <ToolButton label="Screenshot" onClick={onScreenshot} disabled={!current || shooting}>
          {shooting ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />}
        </ToolButton>
      </div>
    </div>
  );
}
