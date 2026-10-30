// A screenshot the server took of the preview (Browser Rendering), with the page's console errors
// and the actions: attach to the chat, open the image.
import { Download, Paperclip, TriangleAlert } from "@/components/icons";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { PreviewShot } from "../../lib/api";
import { attachToChat } from "../../lib/preview";
import { toast } from "../../lib/store";

export function ScreenshotDialog({ shot, onClose }: { shot: PreviewShot | null; onClose: () => void }) {
  const errors = shot?.console.filter((e) => e.type === "error" || e.type === "pageerror") ?? [];
  const a = shot?.attachment;
  return (
    <Dialog open={!!shot} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Screenshot</DialogTitle>
          <DialogDescription className="truncate font-mono text-[12px]">
            {shot?.label}
            {a?.width ? ` · ${a.width}px wide` : ""}
          </DialogDescription>
        </DialogHeader>
        {a && (
          <div className="max-h-[55vh] overflow-auto rounded-lg bg-muted">
            <img src={a.url} alt={`Screenshot of ${shot?.label}`} className="mx-auto block h-auto max-w-full" />
          </div>
        )}
        {errors.length > 0 && (
          <div className="rounded-lg bg-warning-subtle px-3 py-2 text-[12.5px]">
            <div className="mb-1 flex items-center gap-1.5 font-medium">
              <TriangleAlert size={13} weight="bold" className="text-warning" />
              {errors.length} console error{errors.length === 1 ? "" : "s"}
            </div>
            <ul className="max-h-24 space-y-0.5 overflow-auto font-mono text-[11.5px] text-muted-foreground">
              {errors.slice(0, 8).map((e, i) => (
                <li key={i} className="truncate" title={e.text}>
                  {e.text}
                </li>
              ))}
            </ul>
          </div>
        )}
        <DialogFooter>
          {a && (
            <a className="btn btn-outline h-9" href={a.url} target="_blank" rel="noreferrer" download={a.name}>
              <Download size={14} /> Open image
            </a>
          )}
          <button
            className="btn btn-primary h-9"
            disabled={!a}
            onClick={() => {
              if (!a) return;
              toast(attachToChat(a) ? "Attached to your message" : "Attached to your next message", "ok");
              onClose();
            }}
          >
            <Paperclip size={14} /> Attach to chat
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
