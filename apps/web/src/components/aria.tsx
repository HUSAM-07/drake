import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Button as AriaButton, Dialog, Modal as AriaModal, ModalOverlay, Switch as AriaSwitch } from "react-aria-components";

// React Aria controls, kept out of ui.tsx so pages without dialogs (landing, sign-in) don't load the library.

// ---------------------------------------------------------------- sheet (React Aria modal, glass that materializes)

export function Modal({ open, onClose, title, children, width = 520 }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: number }) {
  return (
    <ModalOverlay
      isOpen={open}
      onOpenChange={(o) => !o && onClose()}
      isDismissable
      className={({ isEntering, isExiting }) =>
        `fixed inset-0 z-50 flex items-end justify-center bg-black/45 transition-opacity duration-300 sm:items-start sm:p-4 sm:pt-[9vh] ${isEntering ? "opacity-0" : ""} ${isExiting ? "opacity-0" : ""}`
      }
    >
      <AriaModal
        className={({ isEntering, isExiting }) =>
          // Phones get a bottom sheet that slides up; larger screens a centred card that materializes.
          `glass glass-strong w-full overflow-hidden rounded-[var(--radius-2xl)] pb-[env(safe-area-inset-bottom)] transition-[transform,opacity,filter] duration-500 ease-[var(--ease-spring)] max-sm:rounded-b-none sm:pb-0 sm:ease-[var(--ease-bounce)] ${isEntering || isExiting ? "opacity-0 max-sm:translate-y-full sm:translate-y-2 sm:scale-[0.9] sm:blur-md" : ""}`
        }
        style={{ maxWidth: width }}
      >
        <Dialog aria-label={title} className="outline-none">
          <div className="relative flex items-center justify-between px-6 pt-5 pb-2">
            <h2 className="text-[20px] font-semibold tracking-tight">{title}</h2>
            <AriaButton className="btn btn-outline btn-icon h-9 w-9 sm:h-8 sm:w-8" onPress={onClose} aria-label="Close">
              <X size={16} strokeWidth={2.4} />
            </AriaButton>
          </div>
          <div className="relative max-h-[78dvh] overflow-y-auto overscroll-contain px-6 pt-2 pb-6 sm:max-h-[72vh]">{children}</div>
        </Dialog>
      </AriaModal>
    </ModalOverlay>
  );
}

/** iOS switch (React Aria), monochrome: the track fills with the accent, the knob inverts. */
export function Toggle({ checked, onChange, label, ariaLabel }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; ariaLabel?: string }) {
  return (
    <AriaSwitch isSelected={checked} onChange={onChange} className="group inline-flex cursor-pointer items-center gap-3 text-[15px]" aria-label={ariaLabel}>
      <span className="relative h-[31px] w-[51px] shrink-0 rounded-full bg-surface-3 shadow-[inset_0_0_0_1px_var(--line)] transition-colors duration-300 group-data-[selected]:bg-accent">
        <span className="absolute top-[2px] left-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_3px_8px_rgb(0_0_0/0.25),0_3px_1px_rgb(0_0_0/0.06)] transition-[transform,width,background] duration-[450ms] ease-[var(--ease-bounce)] group-data-[pressed]:w-[33px] group-data-[selected]:translate-x-[20px] group-data-[selected]:bg-[var(--bg)] group-data-[selected]:group-data-[pressed]:translate-x-[14px]" />
      </span>
      {label && <span>{label}</span>}
    </AriaSwitch>
  );
}
