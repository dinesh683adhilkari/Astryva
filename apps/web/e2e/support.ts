import { randomBytes, randomUUID } from "node:crypto";

import { expect, type BrowserContext, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

/** Admin helpers for E2E setup/teardown only (Node side; never shipped to the browser). */
export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("E2E needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const newEmail = () => `astryva-test+${randomUUID()}@example.com`;
export const newPassword = () => `pw-${randomBytes(12).toString("base64url")}`;

export class Users {
  private ids: string[] = [];
  private admin = adminClient();

  async confirmed() {
    const email = newEmail();
    const password = newPassword();
    const { data, error } = await this.admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) throw new Error(`createUser failed: ${error?.code}`);
    this.ids.push(data.user.id);
    return { id: data.user.id, email, password };
  }

  /** Unconfirmed sign-up plus its verification token hash (no e-mail sent). */
  async unconfirmed() {
    const email = newEmail();
    const password = newPassword();
    const { data, error } = await this.admin.auth.admin.generateLink({ type: "signup", email, password });
    if (error || !data.user) throw new Error(`generateLink failed: ${error?.code}`);
    this.ids.push(data.user.id);
    return { id: data.user.id, email, password, tokenHash: data.properties.hashed_token };
  }

  async recoveryTokenHash(email: string) {
    const { data, error } = await this.admin.auth.admin.generateLink({ type: "recovery", email });
    if (error) throw new Error(`generateLink failed: ${error.code}`);
    return data.properties.hashed_token;
  }

  async profile(id: string) {
    const { data } = await this.admin.from("user_profiles").select("*").eq("id", id).single();
    return data;
  }

  async cleanup() {
    for (const id of this.ids) await this.admin.auth.admin.deleteUser(id);
    this.ids = [];
  }
}

export async function signIn(page: Page, email: string, password: string, path = "/login") {
  await page.goto(path);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Alerts in the page content (Next.js also renders a hidden role=alert route announcer). */
export const alertIn = (page: Page) => page.locator("main").getByRole("alert");

/** Sign out of this device and wait until the redirect has landed (the session is gone). */
export async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/login\?signed_out=1$/);
}

export async function expectOnProfile(page: Page) {
  await expect(page).toHaveURL(/\/settings\/profile/);
  await expect(page.getByRole("heading", { name: "Profile", level: 1 })).toBeVisible();
}

/**
 * Mark the stored Supabase session as expired (as if the access token's lifetime had passed),
 * so the next server request must use the refresh token. Handles chunked cookies.
 */
export async function expireSessionCookie(context: BrowserContext) {
  const all = await context.cookies();
  const parts = all
    .filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name))
    .sort((a, b) => Number(a.name.split(".")[1] ?? 0) - Number(b.name.split(".")[1] ?? 0));
  if (parts.length === 0) throw new Error("no auth cookie");
  const base = parts[0].name.replace(/\.\d+$/, "");
  let raw = parts.map((c) => c.value).join("");
  raw = raw.startsWith("base64-") ? Buffer.from(raw.slice(7), "base64url").toString() : decodeURIComponent(raw);
  const session = JSON.parse(raw);
  session.expires_at = Math.floor(Date.now() / 1000) - 60;
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  await context.clearCookies({ name: new RegExp(`^${base}`) });
  const chunks = value.match(/.{1,3180}/g)!;
  await context.addCookies(
    chunks.map((v, i) => ({
      name: chunks.length === 1 ? base : `${base}.${i}`,
      value: v,
      domain: parts[0].domain,
      path: parts[0].path,
      sameSite: parts[0].sameSite,
      httpOnly: parts[0].httpOnly,
      secure: parts[0].secure,
      expires: parts[0].expires,
    })),
  );
}
