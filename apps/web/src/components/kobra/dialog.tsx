// Dialog (Kobra): a modal window over the page, and (with `alert`) the alert dialog that asks
// before something destructive. One file, two primitives: Radix Dialog by default, Radix
// AlertDialog when `alert` is set (no outside-click dismissal, focus starts on Cancel). Thirteen
// parts: Dialog, DialogTrigger, DialogPortal, DialogOverlay, DialogContent, DialogHeader,
// DialogTitle, DialogDescription, DialogBody, DialogFooter, DialogClose, plus DialogSteps and
// DialogStep for `multiStep` flows (one step at a time, sliding between steps while the dialog's
// height animates), with `useDialogSteps()` for Back / Continue buttons and DialogAction for an
// alert's confirm. Esc closes, focus is trapped and returns to the trigger. Centred card on
// larger screens, a bottom sheet on phones. Scale-and-fade in, instant under reduced motion.
import "./styles/overlays.css";
import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { AlertDialog as AlertPrimitive, Dialog as DialogPrimitive } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import { X } from "@/components/icons-kobra";
import { cn, DUR, EASE, useControllableState, useReducedMotion } from "./_shared";

type DialogContextValue = { alert: boolean; multiStep: boolean };
const DialogContext = createContext<DialogContextValue>({ alert: false, multiStep: true });
const useDialog = () => useContext(DialogContext);

export interface DialogProps {
  children?: ReactNode;
  /** Controlled visibility. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Blocks the page behind and traps focus (ignored by alert dialogs, which are always modal). */
  modal?: boolean;
  /** DialogSteps slide between steps and animate the dialog's height. Off: steps swap in place. */
  multiStep?: boolean;
  /** The confirming alert dialog: role="alertdialog", no outside-click dismissal, focus on Cancel. */
  alert?: boolean;
}

export function Dialog({ children, open, defaultOpen = false, onOpenChange, modal = true, multiStep = true, alert = false }: DialogProps) {
  const ctx = useMemo(() => ({ alert, multiStep }), [alert, multiStep]);
  return (
    <DialogContext.Provider value={ctx}>
      {alert ? (
        <AlertPrimitive.Root open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
          {children}
        </AlertPrimitive.Root>
      ) : (
        <DialogPrimitive.Root open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange} modal={modal}>
          {children}
        </DialogPrimitive.Root>
      )}
    </DialogContext.Provider>
  );
}

export function DialogTrigger(props: ComponentProps<typeof DialogPrimitive.Trigger>) {
  const { alert } = useDialog();
  const T = alert ? AlertPrimitive.Trigger : DialogPrimitive.Trigger;
  return <T data-slot="dialog-trigger" data-sound="open" {...props} />;
}

export function DialogPortal(props: ComponentProps<typeof DialogPrimitive.Portal>) {
  const { alert } = useDialog();
  const P = alert ? AlertPrimitive.Portal : DialogPrimitive.Portal;
  return <P data-slot="dialog-portal" {...props} />;
}

export function DialogOverlay({ className, ...props }: ComponentProps<typeof DialogPrimitive.Overlay>) {
  const { alert } = useDialog();
  const O = alert ? AlertPrimitive.Overlay : DialogPrimitive.Overlay;
  return <O data-slot="dialog-overlay" className={cn("k-overlay fixed inset-0 z-50 bg-overlay", className)} {...props} />;
}

export interface DialogContentProps extends ComponentProps<typeof DialogPrimitive.Content> {
  /** The ✕ in the corner. On by default for dialogs, off for alert dialogs. */
  showCloseButton?: boolean;
}

export function DialogContent({ className, children, showCloseButton, ...props }: DialogContentProps) {
  const { alert } = useDialog();
  const C = alert ? AlertPrimitive.Content : DialogPrimitive.Content;
  const showX = showCloseButton ?? !alert;
  return (
    <DialogPortal>
      <DialogOverlay />
      <C
        data-slot="dialog-content"
        className={cn(
          // Centred with auto margins (not a translate) so the scale animation owns transform.
          "k-dialog fixed inset-0 z-50 m-auto flex h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md flex-col overflow-hidden rounded-2xl bg-popover text-popover-foreground shadow-flyout outline-none",
          // Phones: a bottom sheet, full width, clear of the home indicator.
          "max-sm:mx-0 max-sm:mb-0 max-sm:max-h-[calc(100dvh-1rem)] max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:pb-[env(safe-area-inset-bottom)]",
          className,
        )}
        {...props}
      >
        {children}
        {showX && (
          <DialogClose
            aria-label="Close"
            className="absolute top-3.5 right-3.5 inline-flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none"
          >
            <X size={16} weight="bold" />
          </DialogClose>
        )}
      </C>
    </DialogPortal>
  );
}

export function DialogHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="dialog-header" className={cn("flex flex-col gap-1 px-5 pt-5 pr-14", className)} {...props} />;
}

export function DialogTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  const { alert } = useDialog();
  const T = alert ? AlertPrimitive.Title : DialogPrimitive.Title;
  return <T data-slot="dialog-title" className={cn("text-base leading-snug font-medium text-foreground", className)} {...props} />;
}

export function DialogDescription({ className, ...props }: ComponentProps<typeof DialogPrimitive.Description>) {
  const { alert } = useDialog();
  const D = alert ? AlertPrimitive.Description : DialogPrimitive.Description;
  return <D data-slot="dialog-description" className={cn("text-sm text-muted-foreground", className)} {...props} />;
}

/** The middle of the dialog; scrolls when the content is taller than the screen. */
export function DialogBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="dialog-body" className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4", className)} {...props} />;
}

export function DialogFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn("flex flex-col-reverse gap-2 px-5 pb-5 sm:flex-row sm:items-center sm:justify-end", className)}
      {...props}
    />
  );
}

/** Closes the dialog. In an alert dialog it is the Cancel (where focus starts). */
export function DialogClose(props: ComponentProps<typeof DialogPrimitive.Close>) {
  const { alert } = useDialog();
  const C = alert ? AlertPrimitive.Cancel : DialogPrimitive.Close;
  return <C data-slot="dialog-close" data-sound="close" {...props} />;
}

/** Confirms and closes: AlertDialog's Action in an alert dialog, a plain close otherwise. */
export function DialogAction(props: ComponentProps<typeof DialogPrimitive.Close>) {
  const { alert } = useDialog();
  const A = alert ? AlertPrimitive.Action : DialogPrimitive.Close;
  return <A data-slot="dialog-action" {...props} />;
}

// ---------------------------------------------------------------- steps

type StepsContextValue = { step: number; count: number; next: () => void; back: () => void; goTo: (step: number) => void };
const StepsContext = createContext<StepsContextValue | null>(null);

/** Back / Continue for the DialogSteps around you. */
export function useDialogSteps(): StepsContextValue {
  const ctx = useContext(StepsContext);
  if (!ctx) throw new Error("useDialogSteps must be used inside <DialogSteps>");
  return ctx;
}

export interface DialogStepsProps extends Omit<HTMLAttributes<HTMLDivElement>, "onChange"> {
  /** The active step (0-based), controlled. */
  step?: number;
  defaultStep?: number;
  onStepChange?: (step: number) => void;
}

/**
 * Shows one DialogStep at a time. Moving forward slides the next step in from the right, back
 * slides from the left, and the height follows the new step. Focus moves to the new step's first
 * field (or the element marked data-autofocus).
 */
export function DialogSteps({ step, defaultStep = 0, onStepChange, children, className, ...props }: DialogStepsProps) {
  const { multiStep } = useDialog();
  const reduced = useReducedMotion();
  const animated = multiStep && !reduced;
  const steps = Children.toArray(children).filter(isValidElement);
  const count = steps.length;
  const [raw, setStep] = useControllableState({ value: step, defaultValue: defaultStep, onChange: onStepChange });
  const current = Math.min(Math.max(raw, 0), Math.max(count - 1, 0));

  // Direction of travel, fixed at the moment the step changes (so re-renders mid-slide keep it).
  const shown = useRef(current);
  const dir = useRef(1);
  if (shown.current !== current) {
    dir.current = current > shown.current ? 1 : -1;
    shown.current = current;
  }
  const direction = dir.current;

  const ctx = useMemo<StepsContextValue>(
    () => ({
      step: current,
      count,
      next: () => setStep((s) => Math.min(s + 1, count - 1)),
      back: () => setStep((s) => Math.max(s - 1, 0)),
      goTo: (s) => setStep(Math.min(Math.max(s, 0), count - 1)),
    }),
    [current, count, setStep],
  );

  // Track the active step's height so the frame can animate to it.
  const measure = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    const el = measure.current;
    if (!el || !animated) return;
    setHeight(el.offsetHeight);
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [animated]);

  // After a step change, put focus on the new step's first field.
  const first = useRef(true);
  const stepRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const el = stepRef.current;
    if (!el) return;
    const target = el.querySelector<HTMLElement>("[data-autofocus], input:not([disabled]), textarea:not([disabled]), select:not([disabled])");
    target?.focus({ preventScroll: true });
  }, [current]);

  const body = (
    <div
      ref={stepRef}
      key={current}
      data-slot="dialog-step-frame"
      role="group"
      aria-roledescription="step"
      aria-label={`Step ${current + 1} of ${count}`}
    >
      {steps[current]}
    </div>
  );

  return (
    <StepsContext.Provider value={ctx}>
      <motion.div
        data-slot="dialog-steps"
        data-step={current}
        // A little room so focus rings aren't clipped while the frame hides overflow.
        className={cn("-m-1 overflow-hidden p-1", className)}
        initial={false}
        animate={animated && height !== undefined ? { height: height + 8 } : undefined}
        transition={{ duration: DUR.base, ease: EASE }}
        {...(props as ComponentProps<typeof motion.div>)}
      >
        <div ref={measure} className="relative">
          {animated ? (
            <AnimatePresence initial={false} mode="popLayout" custom={direction}>
              <motion.div
                key={current}
                custom={direction}
                variants={{
                  enter: (d: number) => ({ x: d * 32, opacity: 0 }),
                  center: { x: 0, opacity: 1 },
                  exit: (d: number) => ({ x: d * -32, opacity: 0 }),
                }}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: DUR.base, ease: EASE }}
              >
                {body}
              </motion.div>
            </AnimatePresence>
          ) : (
            body
          )}
        </div>
      </motion.div>
    </StepsContext.Provider>
  );
}

/** One step of a DialogSteps flow. */
export function DialogStep({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="dialog-step" className={cn("flex flex-col gap-4", className)} {...props} />;
}
