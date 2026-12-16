"use client";

import { useActionState } from "react";

import { FormMessage, SubmitButton } from "@/components/auth/form-controls";
import { IDLE } from "@/lib/auth/action-state";
import { forgotPasswordAction } from "@/server/actions/auth";

/** Password change for signed-in users: proves mailbox control via an e-mailed link. */
export function SendResetLinkForm({ email }: { email: string }) {
  const [state, action] = useActionState(forgotPasswordAction, IDLE);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="email" value={email} />
      <FormMessage state={state.status === "success" ? { ...state, message: "Check your inbox — we've sent a link to choose a new password. It expires in one hour." } : state} />
      <div className="sm:max-w-64">
        <SubmitButton pendingLabel="Sending…">Email me a reset link</SubmitButton>
      </div>
    </form>
  );
}
