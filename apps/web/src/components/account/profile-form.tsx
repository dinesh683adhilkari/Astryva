"use client";

import { useActionState, useState } from "react";

import { FormMessage, SelectField, SubmitButton, TextField } from "@/components/auth/form-controls";
import { IDLE } from "@/lib/auth/action-state";
import type { CountryOption } from "@/lib/geo/countries";
import { updateProfileAction } from "@/server/actions/profile";

export type ProfileFormValues = {
  fullName: string;
  username: string;
  country: string;
  timezone: string;
  gender: string;
  dateOfBirth: string;
};

const GENDERS = [
  ["", "Not set"],
  ["female", "Female"],
  ["male", "Male"],
  ["non_binary", "Non-binary"],
  ["other", "Other"],
  ["prefer_not_to_say", "Prefer not to say"],
] as const;

export function ProfileForm({
  initial,
  countries,
  timeZones,
  today,
}: {
  initial: ProfileFormValues;
  countries: CountryOption[];
  timeZones: string[];
  today: string;
}) {
  const [state, action] = useActionState(updateProfileAction, IDLE);
  const v = (k: keyof ProfileFormValues) => state.values?.[k] ?? initial[k];
  const err = state.fieldErrors ?? {};

  const [tz, setTz] = useState(initial.timezone);
  const [zones, setZones] = useState(() => (initial.timezone && !timeZones.includes(initial.timezone) ? [initial.timezone, ...timeZones] : timeZones));

  function applyDeviceZone() {
    const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!device) return;
    if (!zones.includes(device)) setZones((z) => [device, ...z]);
    setTz(device);
  }

  return (
    <form action={action} noValidate className="space-y-6">
      <FormMessage state={state} />
      {err.form && <p role="alert" className="text-sm text-danger-400">{err.form}</p>}

      <div className="grid gap-6 sm:grid-cols-2">
        <TextField name="fullName" label="Name" optional autoComplete="name" maxLength={120} defaultValue={v("fullName")} error={err.fullName} />
        <TextField
          name="username"
          label="Username"
          optional
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={30}
          defaultValue={v("username")}
          error={err.username}
          hint="3–30 lowercase letters, digits or underscores."
        />
        <SelectField name="country" label="Country" optional defaultValue={v("country")} error={err.country} autoComplete="country">
          <option value="">Not set</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </SelectField>
        <div className="space-y-2">
          <SelectField name="timezone" label="Time zone" optional value={tz} onChange={(e) => setTz(e.target.value)} error={err.timezone}>
            <option value="">Not set</option>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z.replaceAll("_", " ")}
              </option>
            ))}
          </SelectField>
          <button type="button" onClick={applyDeviceZone} className="text-xs text-gold-300 underline-offset-4 hover:underline">
            Use this device&apos;s time zone
          </button>
        </div>
        <SelectField name="gender" label="Gender" optional defaultValue={v("gender")} error={err.gender}>
          {GENDERS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextField
          name="dateOfBirth"
          label="Date of birth"
          optional
          type="date"
          min="1900-01-01"
          max={today}
          defaultValue={v("dateOfBirth")}
          error={err.dateOfBirth}
          hint="For your account only. Charts use the birth details you add to a birth profile."
        />
      </div>

      <div className="sm:max-w-56">
        <SubmitButton pendingLabel="Saving…">Save changes</SubmitButton>
      </div>
    </form>
  );
}
