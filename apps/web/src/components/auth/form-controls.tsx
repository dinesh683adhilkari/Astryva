"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

import type { ActionState } from "@/lib/auth/action-state";

const fieldBase =
  "block w-full rounded-xl border bg-night-950/60 px-4 py-3 text-[0.95rem] text-ivory-50 placeholder:text-mist-400/60 " +
  "transition-[border-color,box-shadow] duration-200 ease-astral outline-none " +
  "focus:border-gold-400 focus:shadow-[0_0_0_3px_rgb(198_165_107/0.18)] disabled:opacity-60";

const borderFor = (error?: string) => (error ? "border-danger-400/70" : "border-white/10 hover:border-white/20");

type FieldShellProps = {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  children: (describedBy: string | undefined) => ReactNode;
  trailingLabel?: ReactNode;
};

function FieldShell({ id, label, hint, error, optional, children, trailingLabel }: FieldShellProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="text-sm font-medium text-ivory-50/90">
          {label}
          {optional && <span className="ml-2 text-xs font-normal text-mist-400">optional</span>}
        </label>
        {trailingLabel}
      </div>
      {children(describedBy)}
      {error ? (
        <p id={errorId} className="auth-shake flex items-start gap-2 text-sm text-danger-400">
          <span aria-hidden="true">✶</span>
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs leading-relaxed text-mist-400">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

type TextFieldProps = Omit<ComponentProps<"input">, "id" | "children"> & {
  name: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  trailingLabel?: ReactNode;
};

export function TextField({ name, label, hint, error, optional, trailingLabel, className = "", ...rest }: TextFieldProps) {
  const id = `${useId()}-${name}`;
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} optional={optional} trailingLabel={trailingLabel}>
      {(describedBy) => (
        <input
          id={id}
          name={name}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`${fieldBase} ${borderFor(error)} ${className}`}
          {...rest}
        />
      )}
    </FieldShell>
  );
}

export function PasswordField({ name, label, hint, error, trailingLabel, ...rest }: Omit<TextFieldProps, "type">) {
  const id = `${useId()}-${name}`;
  const [visible, setVisible] = useState(false);
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} trailingLabel={trailingLabel}>
      {(describedBy) => (
        <div className="relative">
          <input
            id={id}
            name={name}
            type={visible ? "text" : "password"}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            autoCapitalize="none"
            spellCheck={false}
            className={`${fieldBase} ${borderFor(error)} pr-20`}
            {...rest}
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-pressed={visible}
            aria-controls={id}
            className="absolute inset-y-1.5 right-1.5 rounded-lg px-3 font-mono text-[0.7rem] uppercase tracking-widest text-mist-400 transition-colors hover:bg-white/5 hover:text-ivory-50"
          >
            {visible ? "Hide" : "Show"}
            <span className="sr-only"> password</span>
          </button>
        </div>
      )}
    </FieldShell>
  );
}

type SelectFieldProps = Omit<ComponentProps<"select">, "id"> & {
  name: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
};

export function SelectField({ name, label, hint, error, optional, children, ...rest }: SelectFieldProps) {
  const id = `${useId()}-${name}`;
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} optional={optional}>
      {(describedBy) => (
        <select
          id={id}
          name={name}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`${fieldBase} ${borderFor(error)} appearance-none bg-[length:12px] bg-[right_1rem_center] bg-no-repeat pr-10`}
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' fill='none' stroke='%23a7a9b8' stroke-width='1.5'/%3E%3C/svg%3E\")",
          }}
          {...rest}
        >
          {children}
        </select>
      )}
    </FieldShell>
  );
}

export function SubmitButton({ children, pendingLabel }: { children: ReactNode; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-disabled={pending}
      className="group relative flex w-full items-center justify-center gap-3 overflow-hidden rounded-full bg-gold-400 px-6 py-3.5 text-sm font-medium text-night-900 transition-[background-color,transform] duration-200 ease-astral hover:bg-gold-300 active:scale-[0.99] disabled:cursor-wait disabled:bg-gold-500"
    >
      {pending && <span aria-hidden="true" className="auth-orbit size-3.5 rounded-full border-2 border-night-900/30 border-t-night-900" />}
      <span>{pending ? pendingLabel : children}</span>
    </button>
  );
}

/** Form-level message in a live region. Errors are announced assertively. */
export function FormMessage({ state }: { state: ActionState }) {
  if (state.status === "idle" || !state.message) return <div aria-live="polite" className="sr-only" />;
  const isError = state.status === "error";
  return (
    <div
      role={isError ? "alert" : "status"}
      className={`auth-rise rounded-xl border px-4 py-3 text-sm leading-relaxed ${
        isError ? "border-danger-400/40 bg-danger-400/10 text-ivory-50" : "border-success-400/40 bg-success-400/10 text-ivory-50"
      }`}
    >
      {state.message}
    </div>
  );
}

/** Static notice (e.g. from a ?error= query parameter) — rendered on the server. */
export function Notice({ tone, children }: { tone: "error" | "info" | "success"; children: ReactNode }) {
  const styles = {
    error: "border-danger-400/40 bg-danger-400/10",
    info: "border-lavender-300/30 bg-lavender-300/10",
    success: "border-success-400/40 bg-success-400/10",
  }[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`auth-rise rounded-xl border px-4 py-3 text-sm leading-relaxed text-ivory-50 ${styles}`}>
      {children}
    </div>
  );
}
