// Input OTP (Kobra): a segmented one-time-code input. Four parts: InputOTP (the root, holding one
// real <input> underneath so paste, SMS autofill (autocomplete="one-time-code") and the numeric
// keyboard on phones all work), InputOTPGroup, InputOTPSlot and InputOTPSeparator. The active slot
// carries a blinking caret; a complete code is checked against `validCode` (default 800813): a
// wrong one shakes the row and says so, the right one turns the slots green and locks them.
// Pass validCode={null} for a plain code field. Digits from other scripts (Arabic-Indic) are
// normalised; anything else is dropped.
import { createContext, forwardRef, useContext, useEffect, useId, useImperativeHandle, useRef, useState, type HTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { AnimatePresence, motion, useAnimationControls } from "motion/react";
import { CheckCircle2, Minus, WarningCircle } from "@/components/icons-kobra";
import { cn, DUR, EASE, useControllableState, useReducedMotion } from "./_shared";
import { useSound } from "./sound";
import "./styles/input-otp.css";

type Status = "idle" | "checking" | "invalid" | "success";

interface SlotState {
  char: string | null;
  isActive: boolean;
  hasCaret: boolean;
}

const OTPContext = createContext<{ slots: SlotState[]; status: Status; disabled: boolean }>({ slots: [], status: "idle", disabled: false });

/** Western digits only: Arabic-Indic and Persian digits are mapped, everything else dropped. */
function digitsOf(text: string) {
  return text.replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) % 16)).replace(/\D/g, "");
}

export interface InputOTPProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange" | "maxLength" | "children"> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Called once the code is complete (and, with validCode, once it checked out). */
  onComplete?: (value: string) => void;
  maxLength?: number;
  /** The code that passes; null turns checking off. */
  validCode?: string | null;
  children?: ReactNode;
  containerClassName?: string;
}

export const InputOTP = forwardRef<HTMLInputElement, InputOTPProps>(function InputOTP(
  { value: valueProp, defaultValue = "", onValueChange, onComplete, maxLength = 6, validCode = "800813", disabled = false, children, className, containerClassName, "aria-label": ariaLabel = "One-time code", ...props },
  ref,
) {
  const [value, setValue] = useControllableState({ value: valueProp, defaultValue, onChange: onValueChange });
  const [status, setStatus] = useState<Status>("idle");
  const [focused, setFocused] = useState(false);
  const [sel, setSel] = useState<[number, number]>([0, 0]);
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => input.current!);
  const reduced = useReducedMotion();
  const shake = useAnimationControls();
  const play = useSound();
  const messageId = useId();

  const syncSelection = () => {
    const el = input.current;
    if (!el) return;
    setSel([el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length]);
  };

  /** Keep the caret at the next empty slot, or on the last digit once full. */
  const park = () => {
    const el = input.current;
    if (!el) return;
    const len = el.value.length;
    if (len < maxLength) el.setSelectionRange(len, len);
    else el.setSelectionRange(maxLength - 1, maxLength);
    syncSelection();
  };

  // Check a complete code.
  useEffect(() => {
    if (value.length < maxLength) {
      setStatus("idle");
      return;
    }
    if (validCode === null) {
      onComplete?.(value);
      return;
    }
    setStatus("checking");
    const t = window.setTimeout(() => {
      if (value === validCode) {
        setStatus("success");
        play("success");
        onComplete?.(value);
        input.current?.blur();
      } else {
        setStatus("invalid");
        play("error");
        if (!reduced) void shake.start({ x: [0, -8, 7, -5, 4, -2, 0], transition: { duration: 0.42, ease: "easeOut" } });
        // Select everything so the next digit starts over.
        requestAnimationFrame(() => {
          input.current?.setSelectionRange(0, maxLength);
          syncSelection();
        });
      }
    }, 650);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, maxLength, validCode]);

  const locked = status === "success" || status === "checking";
  const [start, end] = sel;
  const slots: SlotState[] = Array.from({ length: maxLength }, (_, i) => {
    const char = value[i] ?? null;
    const isActive = focused && !locked && (start === end ? i === Math.min(start, maxLength - 1) : i >= start && i < end);
    return { char, isActive, hasCaret: isActive && start === end && char === null };
  });

  const message =
    status === "invalid" ? (
      <motion.p key="invalid" id={messageId} role="alert" className="flex items-center gap-1.5 text-[13px] text-destructive" initial={{ opacity: 0, y: reduced ? 0 : -2 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: DUR.fast, ease: EASE }}>
        <WarningCircle weight="fill" className="size-4" />
        Invalid code. Please try again.
      </motion.p>
    ) : status === "success" ? (
      <motion.p key="ok" id={messageId} role="status" className="flex items-center gap-1.5 text-[13px] text-success" initial={{ opacity: 0, y: reduced ? 0 : -2 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: DUR.fast, ease: EASE }}>
        <CheckCircle2 weight="fill" className="size-4" />
        Code verified.
      </motion.p>
    ) : null;

  return (
    <OTPContext.Provider value={{ slots, status, disabled }}>
      <div data-slot="input-otp-root" data-status={status} className={cn("flex w-full max-w-[26rem] flex-col items-start gap-2.5", className)}>
        <motion.div
          animate={shake}
          data-slot="input-otp-container"
          className={cn("relative flex w-full items-center gap-2 select-none sm:gap-3", disabled && "opacity-50", containerClassName)}
          style={{ direction: "ltr" }}
        >
          {children}
          <input
            {...props}
            ref={input}
            data-slot="input-otp"
            data-sound="key"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            spellCheck={false}
            aria-label={ariaLabel}
            aria-invalid={status === "invalid" || undefined}
            aria-describedby={message ? messageId : undefined}
            maxLength={maxLength}
            disabled={disabled}
            readOnly={locked}
            value={value}
            onChange={(e) => {
              const next = digitsOf(e.target.value).slice(0, maxLength);
              if (status === "invalid") setStatus("idle");
              setValue(next);
              requestAnimationFrame(syncSelection);
            }}
            onPaste={(e) => {
              // Pull the code out of whatever was pasted ("Your code is 800-813").
              e.preventDefault();
              if (locked) return;
              const pasted = digitsOf(e.clipboardData.getData("text"));
              if (!pasted) return;
              const el = e.currentTarget;
              const from = pasted.length >= maxLength ? 0 : (el.selectionStart ?? value.length);
              const next = (value.slice(0, from) + pasted).slice(0, maxLength);
              if (status === "invalid") setStatus("idle");
              setValue(next);
              requestAnimationFrame(park);
            }}
            onSelect={syncSelection}
            onKeyUp={syncSelection}
            onFocus={() => {
              setFocused(true);
              requestAnimationFrame(park);
            }}
            onBlur={() => setFocused(false)}
            onPointerUp={() => requestAnimationFrame(park)}
            className="absolute inset-0 z-10 size-full cursor-text bg-transparent text-transparent caret-transparent outline-none selection:bg-transparent disabled:cursor-not-allowed"
            style={{ fontSize: 16, letterSpacing: "-0.5em", fontFamily: "monospace" }}
          />
        </motion.div>
        <div aria-live="polite" className="min-h-5">
          <AnimatePresence initial={false} mode="wait">
            {message}
          </AnimatePresence>
        </div>
      </div>
    </OTPContext.Provider>
  );
});

export function InputOTPGroup({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="input-otp-group" className={cn("flex min-w-0 flex-1 items-center gap-2 sm:gap-3", className)} {...props} />;
}

export interface InputOTPSlotProps extends HTMLAttributes<HTMLDivElement> {
  index: number;
}

export function InputOTPSlot({ index, className, style, ...props }: InputOTPSlotProps) {
  const { slots, status } = useContext(OTPContext);
  const reduced = useReducedMotion();
  const slot = slots[index] ?? { char: null, isActive: false, hasCaret: false };
  return (
    <div
      data-slot="input-otp-slot"
      data-index={index}
      data-active={slot.isActive || undefined}
      data-filled={slot.char !== null || undefined}
      className={cn(
        "relative flex aspect-square max-w-14 min-w-0 flex-1 items-center justify-center rounded-lg bg-muted text-xl font-semibold tabular-nums ring-1 ring-border-faint transition-[box-shadow,background-color,color] duration-150 sm:rounded-xl sm:text-2xl",
        slot.isActive && "z-[1] bg-accent ring-[3px] ring-foreground/70",
        status === "invalid" && "text-destructive ring-destructive/50",
        status === "invalid" && slot.isActive && "ring-destructive",
        status === "success" && "bg-success-subtle text-success ring-success/40",
        className,
      )}
      style={style}
      {...props}
    >
      <span aria-hidden className={cn("grid place-items-center", status === "checking" && "k-otp-wave", status === "checking" && reduced && "opacity-60")} style={{ ["--k-otp-i" as string]: index }}>
        {slot.char === null && !slot.hasCaret && <span className="col-start-1 row-start-1 text-tertiary opacity-40">0</span>}
        <AnimatePresence initial={false}>
          {slot.char !== null && (
            <motion.span
              key={slot.char}
              className="col-start-1 row-start-1"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6, filter: "blur(2px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -4, filter: "blur(2px)", transition: { duration: DUR.fast } }}
              transition={{ duration: DUR.base, ease: EASE }}
            >
              {slot.char}
            </motion.span>
          )}
        </AnimatePresence>
        {slot.hasCaret && <span className="k-otp-caret col-start-1 row-start-1 h-[1.1em] w-px bg-foreground" />}
      </span>
    </div>
  );
}

export function InputOTPSeparator({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div data-slot="input-otp-separator" role="separator" className={cn("flex shrink-0 items-center text-tertiary", className)} {...props}>
      <Minus weight="bold" className="size-4" />
    </div>
  );
}
