import { expect, test } from "@playwright/test";

import { expectOnProfile, expireSessionCookie, newEmail, newPassword, signIn, Users } from "./support";

const users = new Users();
test.afterAll(async () => users.cleanup());

test.describe("route protection", () => {
  test("anonymous visitors are sent to sign-in and returned afterwards @mobile", async ({ page }) => {
    await page.goto("/settings/profile");
    await expect(page).toHaveURL(/\/login\?next=%2Fsettings%2Fprofile$/);
    await expect(page.getByText("Please sign in to continue.")).toBeVisible();

    const u = await users.confirmed();
    await page.getByLabel("Email").fill(u.email);
    await page.getByLabel("Password", { exact: true }).fill(u.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expectOnProfile(page);
  });

  test("an off-site next parameter is ignored after sign-in", async ({ page }) => {
    const u = await users.confirmed();
    await signIn(page, u.email, u.password, "/login?next=https%3A%2F%2Fevil.example%2Fsteal");
    await expectOnProfile(page);
    expect(new URL(page.url()).host).toBe("localhost:3123");
  });

  test("signed-in users are redirected away from guest-only pages", async ({ page }) => {
    const u = await users.confirmed();
    await signIn(page, u.email, u.password);
    await expectOnProfile(page);
    for (const path of ["/login", "/signup", "/forgot-password"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/settings\/profile$/);
    }
  });

  test("a forged session cookie grants nothing", async ({ page, context }) => {
    await context.addCookies([
      { name: "sb-ymelrgpmeavgxahztjvf-auth-token", value: "base64-eyJhY2Nlc3NfdG9rZW4iOiJmb3JnZWQifQ", url: "http://localhost:3123" },
    ]);
    await page.goto("/settings/profile");
    await expect(page).toHaveURL(/\/login\?next=/);
  });
});

test.describe("sign-in", () => {
  test("invalid credentials show one generic error for both cases @mobile", async ({ page }) => {
    const u = await users.confirmed();
    await signIn(page, u.email, "definitely-wrong");
    const alert = page.getByRole("alert");
    await expect(alert).toHaveText("That email and password combination is not correct.");
    await expect(page.getByLabel("Email")).toHaveValue(u.email);

    await signIn(page, newEmail(), "definitely-wrong");
    await expect(page.getByRole("alert")).toHaveText("That email and password combination is not correct.");
  });

  test("client input is validated on the server with field messages", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Enter a valid email address").or(page.getByText("Enter your email address"))).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
  });

  test("session persists across reloads and new tabs; sign-out ends it", async ({ page, context }) => {
    const u = await users.confirmed();
    await signIn(page, u.email, u.password);
    await expectOnProfile(page);
    await page.reload();
    await expectOnProfile(page);
    const tab = await context.newPage();
    await tab.goto("/settings/profile");
    await expectOnProfile(tab);
    await tab.close();

    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page).toHaveURL(/\/login\?signed_out=1$/);
    await expect(page.getByText("You've signed out.")).toBeVisible();
    await page.goto("/settings/profile");
    await expect(page).toHaveURL(/\/login\?next=/);
  });

  test("sign out everywhere ends sessions in other browsers", async ({ page, browser }) => {
    const u = await users.confirmed();
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await signIn(otherPage, u.email, u.password);
    await expectOnProfile(otherPage);

    await signIn(page, u.email, u.password);
    await expectOnProfile(page);
    await page.getByRole("button", { name: "Sign out everywhere" }).click();
    await expect(page).toHaveURL(/signed_out=everywhere/);

    // The other browser's access token stays cryptographically valid until it expires, but its
    // refresh token is revoked: once it expires the session cannot be renewed.
    await expireSessionCookie(other);
    await otherPage.goto("/settings/profile");
    await expect(otherPage).toHaveURL(/\/login\?next=/);
    await other.close();
  });
});

test("an expired access token is refreshed transparently while the session is valid", async ({ page, context }) => {
  const u = await users.confirmed();
  await signIn(page, u.email, u.password);
  await expectOnProfile(page);
  await expireSessionCookie(context);
  await page.goto("/settings/profile");
  await expectOnProfile(page);
});

test.describe("registration & verification", () => {
  test("sign-up validation shows accessible field errors without contacting Supabase", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Email").fill("not-an-email");
    await page.getByLabel("Password", { exact: true }).fill("short");
    await page.getByLabel("Confirm password").fill("different");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Enter a valid email address")).toBeVisible();
    await expect(page.getByText("Use at least 8 characters")).toBeVisible();
    await expect(page.getByText("Passwords do not match")).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveValue("not-an-email");
    await expect(page).toHaveURL(/\/signup$/);
  });

  test("unconfirmed users are told to confirm; the e-mailed link verifies once", async ({ page }) => {
    const u = await users.unconfirmed();
    await signIn(page, u.email, u.password);
    await expect(page.getByRole("alert")).toContainText("confirm your email address");
    await expect(page.getByRole("link", { name: "Send a new confirmation link" })).toBeVisible();

    await page.goto(`/auth/callback?token_hash=${u.tokenHash}&type=signup`);
    await expectOnProfile(page);
    await expect(page.getByText("Your email address is confirmed.")).toBeVisible();
    expect((await users.profile(u.id))?.email).toBe(u.email);

    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.goto(`/auth/callback?token_hash=${u.tokenHash}&type=signup`);
    await expect(page).toHaveURL(/\/login\?error=link_expired$/);
    await expect(page.getByRole("alert")).toContainText("expired or was already used");

    await signIn(page, u.email, u.password);
    await expectOnProfile(page);
  });

  test("verify-email page gives the same answer for any address", async ({ page }) => {
    await page.goto("/verify-email");
    await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
    await page.getByLabel("Email").fill("bad");
    await page.getByRole("button", { name: "Resend confirmation link" }).click();
    await expect(page.getByText("Enter a valid email address")).toBeVisible();
  });

  test("malformed callback links are rejected", async ({ page }) => {
    await page.goto("/auth/callback?token_hash=%3Cscript%3E&type=signup");
    await expect(page).toHaveURL(/error=link_invalid/);
    await page.goto("/auth/callback");
    await expect(page).toHaveURL(/error=link_invalid/);
  });
});

test.describe("password reset", () => {
  test("forgot-password answers identically for unknown addresses", async ({ page }) => {
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(newEmail());
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("status").filter({ hasText: "If an account exists" })).toBeVisible();
  });

  test("reset page refuses visitors without a fresh recovery link", async ({ page }) => {
    await page.goto("/reset-password");
    await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();

    const u = await users.confirmed();
    await signIn(page, u.email, u.password);
    await expectOnProfile(page);
    await page.goto("/reset-password");
    await expect(page.getByRole("heading", { name: "This link has expired" })).toBeVisible();
  });

  test("a recovery link lets the user choose a new password; the old one stops working @mobile", async ({ page }) => {
    const u = await users.confirmed();
    const hash = await users.recoveryTokenHash(u.email);
    await page.goto(`/auth/callback?token_hash=${hash}&type=recovery&next=https://evil.example`);
    await expect(page).toHaveURL(/\/reset-password$/);
    await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();

    const next = newPassword();
    await page.getByLabel("Password", { exact: true }).fill(next);
    await page.getByLabel("Confirm password").fill(next);
    await page.getByRole("button", { name: "Set new password" }).click();
    await expectOnProfile(page);
    await expect(page.getByText("Your password has been changed")).toBeVisible();

    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await signIn(page, u.email, u.password);
    await expect(page.getByRole("alert")).toHaveText("That email and password combination is not correct.");
    await signIn(page, u.email, next);
    await expectOnProfile(page);

    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page.goto(`/auth/callback?token_hash=${hash}&type=recovery`);
    await expect(page).toHaveURL(/error=link_expired/);
  });
});

test.describe("profile", () => {
  test("updates persist, invalid values are explained, e-mail is read-only @mobile", async ({ page }) => {
    const u = await users.confirmed();
    await signIn(page, u.email, u.password);
    await expectOnProfile(page);
    await expect(page.getByText(u.email)).toBeVisible();
    await expect(page.locator("input[name=email]")).toHaveCount(0);

    const username = `e2e_${Date.now().toString(36)}`;
    await page.getByLabel("Name").fill("Asha Test");
    await page.getByLabel("Username").fill(username.toUpperCase());
    await page.getByLabel("Country").selectOption("NP");
    await page.getByLabel("Time zone").selectOption({ index: 5 });
    await page.getByLabel("Gender").selectOption("prefer_not_to_say");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Profile saved." })).toBeVisible();

    await page.reload();
    await expect(page.getByLabel("Name")).toHaveValue("Asha Test");
    await expect(page.getByLabel("Username")).toHaveValue(username);
    await expect(page.getByLabel("Country")).toHaveValue("NP");
    const row = await users.profile(u.id);
    expect(row).toMatchObject({ full_name: "Asha Test", username, country: "NP", gender: "prefer_not_to_say", email: u.email });

    await page.getByLabel("Username").fill("has spaces");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("3–30 lowercase letters, digits or underscores").first()).toBeVisible();
    await expect(page.getByLabel("Username")).toHaveAttribute("aria-invalid", "true");
    expect((await users.profile(u.id))?.username).toBe(username);
  });

  test("a username already taken by someone else is refused", async ({ page }) => {
    const a = await users.confirmed();
    const b = await users.confirmed();
    const taken = `taken_${Date.now().toString(36)}`;
    await signIn(page, a.email, a.password);
    await page.getByLabel("Username").fill(taken);
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Profile saved." })).toBeVisible();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();

    await signIn(page, b.email, b.password);
    await page.getByLabel("Username").fill(taken);
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("That username is taken")).toBeVisible();
  });
});

test("landing header reflects auth state", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Create account" })).toBeVisible();
  const u = await users.confirmed();
  await signIn(page, u.email, u.password);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Your account" })).toBeVisible();
});
