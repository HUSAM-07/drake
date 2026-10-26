// Form (Kobra): validated form composition. Kobra builds on React Hook Form; ours carries its own
// small form state instead (`useForm`), with the same shape: defaultValues, per-field rules and a
// whole-form `validate`, and a mode (validate on blur, on submit, or on change; once a field has
// shown an error it re-checks as you type). Seven parts: Form (the <form>, `render` swaps it),
// FormField (a render prop handing you `field` props), FormItem, FormLabel, FormControl (puts the
// id, aria-describedby and aria-invalid on your control), FormDescription and FormMessage (a
// polite live region, so errors are announced). On submit it focuses the first invalid field;
// while `onValid` runs `isSubmitting` drives the Button's loading state; errors set from the
// server (`setError`) land on their field; `isSubmitSuccessful` is the success state.
import {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type FormHTMLAttributes,
  type HTMLAttributes,
  type LabelHTMLAttributes,
  type ReactNode,
} from "react";
import { Slot } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import { cn, enter, renderElement, useReducedMotion, type RenderProp } from "./_shared";

// ---------------------------------------------------------------- useForm

export type FormValues = Record<string, unknown>;
export type FormErrors<V extends FormValues> = Partial<Record<keyof V | "root", string>>;
/** Return a message to fail, or nothing to pass. */
export type FieldRule<V extends FormValues, K extends keyof V> = (value: V[K], values: V) => string | undefined | null | false;

export interface UseFormOptions<V extends FormValues> {
  defaultValues: V;
  rules?: { [K in keyof V]?: FieldRule<V, K> };
  validate?: (values: V) => Partial<Record<keyof V, string | undefined>>;
  /** When a field is first checked. Default onBlur. */
  mode?: "onBlur" | "onSubmit" | "onChange";
}

export interface FieldControlProps<T> {
  name: string;
  value: T;
  onChange: (eventOrValue: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement> | T) => void;
  onBlur: () => void;
  ref: (el: HTMLElement | null) => void;
}

export interface FormApi<V extends FormValues> {
  values: V;
  errors: FormErrors<V>;
  touched: Partial<Record<keyof V, boolean>>;
  isSubmitting: boolean;
  isSubmitted: boolean;
  isSubmitSuccessful: boolean;
  setValue: <K extends keyof V>(name: K, value: V[K]) => void;
  setError: (name: keyof V | "root", message: string | undefined) => void;
  clearErrors: () => void;
  reset: (values?: V) => void;
  /** Wrap your submit handler: validates, focuses the first invalid field, tracks submitting. */
  handleSubmit: (onValid: (values: V) => unknown) => (event?: FormEvent) => Promise<void>;
  field: <K extends keyof V & string>(name: K) => FieldControlProps<V[K]>;
}

function isEvent(x: unknown): x is ChangeEvent<HTMLInputElement> {
  return typeof x === "object" && x !== null && "target" in x && typeof (x as { target: unknown }).target === "object";
}

export function useForm<V extends FormValues>({ defaultValues, rules, validate, mode = "onBlur" }: UseFormOptions<V>): FormApi<V> {
  const [values, setValues] = useState<V>(defaultValues);
  const [errors, setErrors] = useState<FormErrors<V>>({});
  const [touched, setTouched] = useState<Partial<Record<keyof V, boolean>>>({});
  const [isSubmitting, setSubmitting] = useState(false);
  const [isSubmitted, setSubmitted] = useState(false);
  const [isSubmitSuccessful, setSuccess] = useState(false);
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const errorsRef = useRef(errors);
  errorsRef.current = errors;
  const opts = useRef({ rules, validate, mode, defaultValues });
  opts.current = { rules, validate, mode, defaultValues };
  const elements = useRef(new Map<keyof V, HTMLElement>());
  const state = useRef({ isSubmitted, touched });
  state.current = { isSubmitted, touched };

  const check = useCallback((name: keyof V, all: V): string | undefined => {
    const rule = opts.current.rules?.[name];
    const own = rule ? rule(all[name], all) : undefined;
    if (own) return own;
    return opts.current.validate?.(all)?.[name] || undefined;
  }, []);

  const writeError = useCallback((name: keyof V | "root", message: string | undefined) => {
    setErrors((prev) => {
      if ((prev[name] ?? undefined) === message) return prev;
      const next = { ...prev };
      if (message) next[name] = message;
      else delete next[name];
      errorsRef.current = next;
      return next;
    });
  }, []);

  const setValue = useCallback(
    <K extends keyof V>(name: K, value: V[K]) => {
      const next = { ...valuesRef.current, [name]: value };
      valuesRef.current = next;
      setValues(next);
      setSuccess(false);
      const { mode } = opts.current;
      // Re-check as you type once the field has been checked (or always, in onChange mode).
      if (mode === "onChange" || errorsRef.current[name] || state.current.isSubmitted || (mode === "onBlur" && state.current.touched[name])) {
        writeError(name, check(name, next));
      }
    },
    [check, writeError],
  );

  const focusFirst = useCallback((errs: FormErrors<V>) => {
    for (const key of Object.keys(opts.current.defaultValues) as (keyof V)[]) {
      if (errs[key]) {
        elements.current.get(key)?.focus();
        return;
      }
    }
  }, []);

  const handleSubmit = useCallback(
    (onValid: (values: V) => unknown) => async (event?: FormEvent) => {
      event?.preventDefault();
      setSubmitted(true);
      setSuccess(false);
      const all = valuesRef.current;
      const next: FormErrors<V> = {};
      for (const key of Object.keys(opts.current.defaultValues) as (keyof V)[]) {
        const m = check(key, all);
        if (m) next[key] = m;
      }
      errorsRef.current = next;
      setErrors(next);
      if (Object.keys(next).length) {
        focusFirst(next);
        return;
      }
      setSubmitting(true);
      try {
        await onValid(all);
        // The handler may have called setError (a taken username): then it didn't succeed.
        if (Object.keys(errorsRef.current).length) focusFirst(errorsRef.current);
        else setSuccess(true);
      } catch (err) {
        writeError("root", err instanceof Error ? err.message : "Something went wrong. Try again.");
      } finally {
        setSubmitting(false);
      }
    },
    [check, focusFirst, writeError],
  );

  const reset = useCallback((to?: V) => {
    const v = to ?? opts.current.defaultValues;
    valuesRef.current = v;
    errorsRef.current = {};
    setValues(v);
    setErrors({});
    setTouched({});
    setSubmitted(false);
    setSuccess(false);
  }, []);

  const field = useCallback(
    <K extends keyof V & string>(name: K): FieldControlProps<V[K]> => ({
      name,
      value: valuesRef.current[name],
      onChange: (e) => {
        const v = isEvent(e) ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e;
        setValue(name, v as V[K]);
      },
      onBlur: () => {
        setTouched((t) => (t[name] ? t : { ...t, [name]: true }));
        state.current.touched = { ...state.current.touched, [name]: true };
        if (opts.current.mode !== "onSubmit" || state.current.isSubmitted) writeError(name, check(name, valuesRef.current));
      },
      ref: (el) => {
        if (el) elements.current.set(name, el);
        else elements.current.delete(name);
      },
    }),
    // values in deps so `value` is fresh each render
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [values, setValue, writeError, check],
  );

  return {
    values,
    errors,
    touched,
    isSubmitting,
    isSubmitted,
    isSubmitSuccessful,
    setValue,
    setError: writeError,
    clearErrors: () => {
      errorsRef.current = {};
      setErrors({});
    },
    reset,
    handleSubmit,
    field,
  };
}

// ---------------------------------------------------------------- parts

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const FormContext = createContext<FormApi<any> | null>(null);
const FieldNameContext = createContext<string | null>(null);
const ItemContext = createContext<{ id: string; hasDescription: boolean; setHasDescription: (on: boolean) => void } | null>(null);

export interface FormProps<V extends FormValues> extends FormHTMLAttributes<HTMLFormElement> {
  form: FormApi<V>;
  render?: RenderProp;
}

export function Form<V extends FormValues>({ form, render, className, ...props }: FormProps<V>) {
  return (
    <FormContext.Provider value={form}>
      {renderElement(render, "form", {
        "data-slot": "form",
        noValidate: true,
        "aria-busy": form.isSubmitting || undefined,
        className: cn("flex w-full flex-col gap-5", className),
        ...props,
      })}
    </FormContext.Provider>
  );
}

export interface FormFieldRenderArgs<V extends FormValues, K extends keyof V & string> {
  field: FieldControlProps<V[K]>;
  fieldState: { error?: string; invalid: boolean; touched: boolean };
  form: FormApi<V>;
}

export function FormField<V extends FormValues, K extends keyof V & string>({
  form,
  name,
  render,
}: {
  /** Optional when inside <Form>; pass it to get typed values. */
  form?: FormApi<V>;
  name: K;
  render: (args: FormFieldRenderArgs<V, K>) => ReactNode;
}) {
  const ctx = useContext(FormContext) as FormApi<V> | null;
  const api = form ?? ctx;
  if (!api) throw new Error("<FormField> needs a form: pass `form` or put it inside <Form>");
  const error = api.errors[name];
  return (
    <FieldNameContext.Provider value={name}>
      {render({ field: api.field(name), fieldState: { error, invalid: !!error, touched: !!api.touched[name] }, form: api })}
    </FieldNameContext.Provider>
  );
}

/** Ids and state for the field you're inside (FormItem + FormField). */
export function useFormField() {
  const form = useContext(FormContext);
  const name = useContext(FieldNameContext);
  const item = useContext(ItemContext);
  if (!item) throw new Error("Form parts must sit inside <FormItem>");
  const { id, hasDescription, setHasDescription } = item;
  const error = name && form ? (form.errors[name] as string | undefined) : undefined;
  return { name, error, hasDescription, setHasDescription, itemId: `${id}-control`, descriptionId: `${id}-description`, messageId: `${id}-message` };
}

export function FormItem({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  const id = useId();
  const [hasDescription, setHasDescription] = useState(false);
  return (
    <ItemContext.Provider value={{ id, hasDescription, setHasDescription }}>
      <div data-slot="form-item" className={cn("grid min-w-0 gap-2", className)} {...props} />
    </ItemContext.Provider>
  );
}

export function FormLabel({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  const { error, itemId } = useFormField();
  return (
    <label
      data-slot="form-label"
      data-error={!!error}
      htmlFor={itemId}
      className={cn("w-fit text-sm leading-snug font-medium text-foreground transition-colors duration-150 select-none data-[error=true]:text-destructive", className)}
      {...props}
    />
  );
}

/** Wraps your control and hands it the id, described-by and invalid state. */
export function FormControl(props: HTMLAttributes<HTMLElement>) {
  const { error, itemId, descriptionId, messageId, hasDescription } = useFormField();
  const describedBy = [hasDescription && descriptionId, error && messageId].filter(Boolean).join(" ") || undefined;
  return (
    <Slot.Root
      data-slot="form-control"
      id={itemId}
      aria-describedby={describedBy}
      aria-invalid={!!error || undefined}
      {...props}
    />
  );
}

export function FormDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  const { descriptionId, setHasDescription } = useFormField();
  useLayoutEffect(() => {
    setHasDescription(true);
    return () => setHasDescription(false);
  }, [setHasDescription]);
  return <p id={descriptionId} data-slot="form-description" className={cn("text-[13px] leading-normal text-muted-foreground", className)} {...props} />;
}

/** The field's error (or your children when it has none), in a polite live region. */
export function FormMessage({ className, children, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  const { error, messageId } = useFormField();
  const reduced = useReducedMotion();
  const body = error ?? children;
  return (
    <div aria-live="polite" className="-mt-0.5 empty:hidden">
      <AnimatePresence initial={false} mode="popLayout">
        {body ? (
          <motion.p
            key={String(error ?? "hint")}
            {...enter(reduced, -3)}
            id={messageId}
            data-slot="form-message"
            className={cn("text-[13px] leading-normal", error ? "text-destructive" : "text-muted-foreground", className)}
            {...(props as object)}
          >
            {body}
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** The form-level error (errors.root), e.g. a failed request. */
export function useFormRootError() {
  const form = useContext(FormContext);
  return form?.errors.root as string | undefined;
}

