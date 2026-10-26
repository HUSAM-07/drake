// Input (Kobra): a text input with its label, description and attached controls. Our field:
// 8px radius on the paper colour, a hairline that turns ink on focus (DESIGN.md §4), three sizes,
// invalid and disabled states. Parts:
// - Input: the field itself (`onValueChange` gives the string; `invalid` sets aria-invalid).
// - Field, FieldLabel, FieldDescription, FieldError: the stack around it. Inside a Field the
//   input picks up its id, aria-describedby, aria-invalid and disabled on its own.
// - InputGroup, InputGroupInput, InputGroupAddon, InputGroupButton: a field with attached
//   controls (a leading search icon, a trailing ⌘K, a clear button).
// - PasswordInput: a visibility toggle and, with `strength`, the three-segment PasswordStrength
//   meter (`passwordStrength()` scores 0–3).
import {
  createContext,
  forwardRef,
  useContext,
  useId,
  useLayoutEffect,
  useState,
  type ChangeEvent,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type LabelHTMLAttributes,
  type PointerEvent,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import { cva } from "class-variance-authority";
import { Eye, EyeOff } from "@/components/icons-kobra";
import { cn, DUR, EASE, enter, useControllableState, useReducedMotion } from "./_shared";
import { Button, type ButtonProps } from "./button";

export type InputSize = "sm" | "default" | "lg";

/** The field box, shared by Input and InputGroup. */
export const fieldBox = cva(
  [
    "w-full min-w-0 rounded-md border border-input bg-background text-foreground",
    "transition-[border-color,box-shadow,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]",
  ],
  {
    variants: {
      size: {
        sm: "h-8 text-[13px]",
        default: "h-9 text-sm",
        lg: "h-10 text-[15px]",
      },
    },
    defaultVariants: { size: "default" },
  },
);

// iOS zooms into any focused field under 16px, so touch screens get 16px text.
const textField =
  "placeholder:text-tertiary outline-none pointer-coarse:text-base [&::-webkit-search-cancel-button]:appearance-none file:me-3 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground";

const PAD: Record<InputSize, string> = { sm: "px-2.5", default: "px-3", lg: "px-3.5" };

// ---------------------------------------------------------------- Field

interface FieldCtx {
  id: string;
  descriptionId: string;
  errorId: string;
  invalid: boolean;
  disabled: boolean;
  parts: { description: boolean; error: boolean };
  register: (part: "description" | "error", on: boolean) => void;
}
const FieldContext = createContext<FieldCtx | null>(null);

export interface FieldProps extends HTMLAttributes<HTMLDivElement> {
  invalid?: boolean;
  disabled?: boolean;
}

export function Field({ invalid = false, disabled = false, className, ...props }: FieldProps) {
  const base = useId();
  const [parts, setParts] = useState({ description: false, error: false });
  const register = (part: "description" | "error", on: boolean) => setParts((p) => (p[part] === on ? p : { ...p, [part]: on }));
  return (
    <FieldContext.Provider value={{ id: `${base}-input`, descriptionId: `${base}-description`, errorId: `${base}-error`, invalid, disabled, parts, register }}>
      <div
        role="group"
        data-slot="field"
        data-invalid={invalid || undefined}
        data-disabled={disabled || undefined}
        className={cn("group/field flex w-full min-w-0 flex-col gap-2", className)}
        {...props}
      />
    </FieldContext.Provider>
  );
}

/** Props a control inside a Field picks up: id, described-by, invalid, disabled. */
export function useFieldControl<P extends { id?: string; disabled?: boolean; "aria-describedby"?: string; "aria-invalid"?: InputHTMLAttributes<HTMLInputElement>["aria-invalid"] }>(props: P): P {
  const ctx = useContext(FieldContext);
  if (!ctx) return props;
  const describedBy = [props["aria-describedby"], ctx.parts.description && ctx.descriptionId, ctx.parts.error && ctx.invalid && ctx.errorId].filter(Boolean).join(" ") || undefined;
  return {
    ...props,
    id: props.id ?? ctx.id,
    disabled: props.disabled ?? (ctx.disabled || undefined),
    "aria-describedby": describedBy,
    "aria-invalid": props["aria-invalid"] ?? (ctx.invalid || undefined),
  };
}

export function FieldLabel({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  const ctx = useContext(FieldContext);
  return (
    <label
      data-slot="field-label"
      htmlFor={ctx?.id}
      className={cn("w-fit text-sm leading-snug font-medium text-foreground select-none group-data-disabled/field:opacity-50", className)}
      {...props}
    />
  );
}

export function FieldDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  const ctx = useContext(FieldContext);
  const register = ctx?.register;
  useLayoutEffect(() => {
    register?.("description", true);
    return () => register?.("description", false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <p id={ctx?.descriptionId} data-slot="field-description" className={cn("text-[13px] leading-normal text-muted-foreground group-data-disabled/field:opacity-50", className)} {...props} />;
}

/** The error line; shown while the Field is invalid (or always, outside a Field). */
export function FieldError({ className, children, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  const ctx = useContext(FieldContext);
  const reduced = useReducedMotion();
  const register = ctx?.register;
  useLayoutEffect(() => {
    register?.("error", true);
    return () => register?.("error", false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const show = (ctx ? ctx.invalid : true) && children != null && children !== false;
  return (
    <div aria-live="polite" className="empty:hidden">
      <AnimatePresence initial={false}>
        {show && (
          <motion.p {...enter(reduced, -2)} id={ctx?.errorId} data-slot="field-error" className={cn("text-[13px] leading-normal text-destructive", className)} {...(props as object)}>
            {children}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

// ---------------------------------------------------------------- Input

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  size?: InputSize;
  /** Sets aria-invalid: a red hairline and a red focus ring. */
  invalid?: boolean;
  onValueChange?: (value: string) => void;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ className, size = "default", invalid, onValueChange, onChange, type = "text", ...rest }, ref) {
  const props = useFieldControl({ ...rest, "aria-invalid": invalid || rest["aria-invalid"] || undefined });
  return (
    <input
      ref={ref}
      type={type}
      data-slot="input"
      dir="auto"
      className={cn(
        fieldBox({ size }),
        PAD[size],
        textField,
        "focus:border-ring focus:ring-3 focus:ring-border",
        "aria-invalid:border-destructive aria-invalid:focus:ring-destructive/15",
        "disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-50",
        "read-only:bg-card",
        className,
      )}
      onChange={(e: ChangeEvent<HTMLInputElement>) => {
        onChange?.(e);
        onValueChange?.(e.target.value);
      }}
      {...props}
    />
  );
});

// ---------------------------------------------------------------- InputGroup

const GroupSize = createContext<InputSize>("default");

export interface InputGroupProps extends HTMLAttributes<HTMLDivElement> {
  size?: InputSize;
}

/** A field box holding an input and its addons. Pressing an addon focuses the input. */
export function InputGroup({ className, size = "default", onPointerDown, ...props }: InputGroupProps) {
  return (
    <GroupSize.Provider value={size}>
      <div
        role="group"
        data-slot="input-group"
        className={cn(
          fieldBox({ size }),
          "relative flex items-center",
          "has-[input:focus]:border-ring has-[input:focus]:ring-3 has-[input:focus]:ring-border",
          "has-[input[aria-invalid=true]]:border-destructive has-[input[aria-invalid=true]:focus]:ring-destructive/15",
          "has-[input:disabled]:cursor-not-allowed has-[input:disabled]:bg-muted has-[input:disabled]:opacity-50",
          className,
        )}
        onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
          onPointerDown?.(e);
          const target = e.target as HTMLElement;
          if (e.defaultPrevented || target.closest("input,button,a,textarea,select")) return;
          const input = e.currentTarget.querySelector("input");
          if (input && !input.disabled) {
            e.preventDefault();
            input.focus();
          }
        }}
        {...props}
      />
    </GroupSize.Provider>
  );
}

export const InputGroupInput = forwardRef<HTMLInputElement, Omit<InputProps, "size">>(function InputGroupInput({ className, invalid, onValueChange, onChange, type = "text", ...rest }, ref) {
  const size = useContext(GroupSize);
  const props = useFieldControl({ ...rest, "aria-invalid": invalid || rest["aria-invalid"] || undefined });
  return (
    <input
      ref={ref}
      type={type}
      data-slot="input"
      dir="auto"
      className={cn("h-full min-w-0 flex-1 bg-transparent disabled:cursor-not-allowed", PAD[size], "[[data-slot=input-group-addon][data-align=inline-start]+&]:ps-2", textField, className)}
      onChange={(e: ChangeEvent<HTMLInputElement>) => {
        onChange?.(e);
        onValueChange?.(e.target.value);
      }}
      {...props}
    />
  );
});

export interface InputGroupAddonProps extends HTMLAttributes<HTMLDivElement> {
  align?: "inline-start" | "inline-end";
}

/** An icon, a Kbd, a unit or a button beside the input. */
export function InputGroupAddon({ className, align = "inline-start", ...props }: InputGroupAddonProps) {
  return (
    <div
      data-slot="input-group-addon"
      data-align={align}
      className={cn(
        "flex h-full shrink-0 items-center gap-1 text-muted-foreground select-none [&>svg:not([class*='size-'])]:size-4",
        align === "inline-start" ? "order-first ps-3" : "order-last pe-1.5 [&>kbd]:me-1",
        className,
      )}
      {...props}
    />
  );
}

/** A small ghost button that lives in an addon (clear, show password, copy). */
export const InputGroupButton = forwardRef<HTMLButtonElement, ButtonProps>(function InputGroupButton({ className, variant = "ghost", size = "icon-xs", ...props }, ref) {
  return <Button ref={ref} variant={variant} size={size} className={cn("text-muted-foreground hover:text-foreground", className)} {...props} />;
});

// ---------------------------------------------------------------- Password

/** 0 empty, 1 weak, 2 fair, 3 strong: length, then mixed case with digits, then symbols or length. */
export function passwordStrength(password: string): 0 | 1 | 2 | 3 {
  if (!password) return 0;
  let score = 1;
  if (password.length >= 8 && /[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password)) score++;
  if (score === 2 && (/[^A-Za-z0-9]/.test(password) || password.length >= 14)) score++;
  return score as 1 | 2 | 3;
}

const STRENGTH = [
  { label: "", fill: "" },
  { label: "Weak", fill: "bg-destructive", text: "text-destructive" },
  { label: "Fair", fill: "bg-warning", text: "text-warning" },
  { label: "Strong", fill: "bg-success", text: "text-success" },
] as const;

/** Three segments that fill and colour with the password's strength. */
export function PasswordStrength({ value, className }: { value: string; className?: string }) {
  const score = passwordStrength(value);
  const s = STRENGTH[score];
  return (
    <div data-slot="password-strength" data-score={score} className={cn("flex items-center gap-1.5", className)}>
      {[1, 2, 3].map((i) => (
        <span key={i} aria-hidden className={cn("h-1 flex-1 rounded-full bg-muted transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]", i <= score && s.fill)} />
      ))}
      <span aria-hidden className={cn("w-12 shrink-0 text-end text-xs font-medium", "text" in s ? s.text : "text-tertiary")}>
        {s.label}
      </span>
      <span className="sr-only" aria-live="polite">
        {score ? `Password strength: ${s.label}` : ""}
      </span>
    </div>
  );
}

export interface PasswordInputProps extends Omit<InputProps, "type"> {
  /** Show the three-segment strength meter under the field. */
  strength?: boolean;
  /** Class for the box (className goes there too); the meter sits below it. */
  groupClassName?: string;
}

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(function PasswordInput(
  { strength = false, size = "default", value, defaultValue, onValueChange, className, groupClassName, disabled, ...props },
  ref,
) {
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const [current, setCurrent] = useControllableState<string>({
    value: value === undefined ? undefined : String(value),
    defaultValue: defaultValue === undefined ? "" : String(defaultValue),
    onChange: onValueChange,
  });
  const ctx = useContext(FieldContext);
  const off = disabled ?? ctx?.disabled;
  const box = (
    <InputGroup size={size} className={cn(className, groupClassName)}>
      <InputGroupInput
        ref={ref}
        type={visible ? "text" : "password"}
        autoComplete="current-password"
        spellCheck={false}
        value={current}
        disabled={off}
        onValueChange={setCurrent}
        {...props}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          disabled={off}
          onClick={() => setVisible((v) => !v)}
          data-sound={visible ? "toggleOff" : "toggleOn"}
        >
          <span className="grid">
            <AnimatePresence initial={false}>
              <motion.span
                key={visible ? "hide" : "show"}
                className="grid [grid-area:1/1]"
                initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6, filter: "blur(2px)" }}
                animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6, filter: "blur(2px)" }}
                transition={{ duration: DUR.fast, ease: EASE }}
              >
                {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </motion.span>
            </AnimatePresence>
          </span>
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
  if (!strength) return box;
  return (
    <div data-slot="password-input" className="flex w-full min-w-0 flex-col gap-2">
      {box}
      <PasswordStrength value={current} />
    </div>
  );
});
