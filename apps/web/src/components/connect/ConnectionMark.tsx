// A connection's mark: the vendor's logo where there is one, else a plain icon for what it is (a
// proxy, a local model server, an agent CLI). Tinted with the connection's colour when it has one.
import { FLAVORS, isFlavor, splitDriverId } from "@shipwith/core";
import { Cpu, Route, Sparkles, Terminal } from "@/components/icons";
import { IntegrationLogo } from "../IntegrationLogo";
import { colorClass, markOf } from "../../lib/connections.logic";
import { cn } from "@/lib/utils";

export function DriverMark({ driverId, size = 15 }: { driverId: string; size?: number }) {
  const logo = markOf(driverId);
  if (logo) return <IntegrationLogo name={logo} size={size} />;
  const { driver, flavor } = splitDriverId(driverId);
  if (isFlavor(flavor) && FLAVORS[flavor].local) return <Cpu size={size} />;
  if (flavor === "litellm" || flavor === "custom") return <Route size={size} />;
  if (driver !== "openai-compatible" && driver !== "anthropic" && driver !== "openrouter") return <Terminal size={size} />;
  return <Sparkles size={size} />;
}

/** The mark on a tile (lists, the wizard's cards, the picker's rail), with the colour as a tint. */
export function ConnectionTile({ driverId, color, size = 36, className }: { driverId: string; color?: string | null; size?: number; className?: string }) {
  const tint = colorClass(color);
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-xl text-foreground ring-1 ring-border", tint ? tint.tint : "bg-background", className)} style={{ width: size, height: size }}>
      <DriverMark driverId={driverId} size={Math.round(size * 0.48)} />
    </span>
  );
}
