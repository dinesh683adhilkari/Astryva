/** Result of a form Server Action, consumed by useActionState in client forms. */
export type ActionState = {
  status: "idle" | "success" | "error";
  /** Message for the whole form (shown in a live region). */
  message?: string;
  /** Machine-readable reason, for UI affordances (e.g. offer "resend verification"). */
  code?: string;
  /** First error per field name. */
  fieldErrors?: Record<string, string>;
  /** Non-secret values to put back into the form after a failed submit. Never passwords. */
  values?: Record<string, string>;
};

export const IDLE: ActionState = { status: "idle" };
