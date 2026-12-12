import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { locations, sessions, users } from "../src/db/schema";
import { changePassword, createUser, getSessionUser, login, resetPassword, setUserActive } from "../src/server/auth";
import { SYSTEM_ACTOR } from "../src/server/seed";
import { testDb } from "./helpers";

describe("logins", () => {
  let t: Awaited<ReturnType<typeof testDb>>;
  let amalnerId: string;
  beforeAll(async () => {
    t = await testDb({ seed: true });
    const [a] = await t.db.select().from(locations).where(eq(locations.code, "AMN-COUNTER"));
    amalnerId = a!.id;
  });
  afterAll(() => t.close());

  it("signs in with the app-made first password and asks for a new one", async () => {
    const { firstPassword } = await createUser(t.db, SYSTEM_ACTOR, { name: "Owner One", email: "One@Example.com", role: "owner" });
    const res = await login(t.db, { identifier: "one@example.com", password: firstPassword });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.user.mustChangePassword).toBe(true);
    expect((await getSessionUser(t.db, res.token))?.name).toBe("Owner One");
  });

  it("rejects a wrong password and locks after five tries", async () => {
    const { firstPassword } = await createUser(t.db, SYSTEM_ACTOR, { name: "Owner Two", email: "two@example.com", role: "owner" });
    for (let i = 0; i < 4; i++) expect((await login(t.db, { identifier: "two@example.com", password: "nope" })).ok).toBe(false);
    const fifth = await login(t.db, { identifier: "two@example.com", password: "nope" });
    expect(fifth).toMatchObject({ ok: false, reason: "locked" });
    const right = await login(t.db, { identifier: "two@example.com", password: firstPassword });
    expect(right).toMatchObject({ ok: false, reason: "locked" });
  });

  it("finds a phone login with or without +91", async () => {
    const { firstPassword } = await createUser(t.db, SYSTEM_ACTOR, {
      name: "Packer",
      phone: "98765 43210",
      role: "packer",
    });
    expect((await login(t.db, { identifier: "+919876543210", password: firstPassword })).ok).toBe(true);
    expect((await login(t.db, { identifier: "9876543210", password: firstPassword })).ok).toBe(true);
  });

  it("keeps counter staff out of the web admin", async () => {
    const { firstPassword } = await createUser(t.db, SYSTEM_ACTOR, {
      name: "Counter",
      phone: "9000000001",
      role: "counter_staff",
      locationIds: [amalnerId],
    });
    expect(await login(t.db, { identifier: "9000000001", password: firstPassword })).toMatchObject({ ok: false, reason: "wrong_app" });
    expect((await login(t.db, { identifier: "9000000001", password: firstPassword, app: "android" })).ok).toBe(true);
  });

  it("requires a location for location-scoped roles", async () => {
    await expect(createUser(t.db, SYSTEM_ACTOR, { name: "No loc", phone: "9000000002", role: "counter_staff" })).rejects.toThrow();
  });

  it("changing the password ends other sessions and clears the first-sign-in flag", async () => {
    const { user, firstPassword } = await createUser(t.db, SYSTEM_ACTOR, { name: "Ops", email: "ops@example.com", role: "ops_manager" });
    const a = await login(t.db, { identifier: "ops@example.com", password: firstPassword });
    const b = await login(t.db, { identifier: "ops@example.com", password: firstPassword });
    if (!a.ok || !b.ok) throw new Error("login failed");
    const weak = await changePassword(t.db, { userId: user.id, currentPassword: firstPassword, newPassword: "short" });
    expect(weak.ok).toBe(false);
    const ok = await changePassword(t.db, { userId: user.id, currentPassword: firstPassword, newPassword: "godavari2027x", keepToken: a.token });
    expect(ok.ok).toBe(true);
    expect(await getSessionUser(t.db, a.token)).toMatchObject({ mustChangePassword: false });
    expect(await getSessionUser(t.db, b.token)).toBeNull();
  });

  it("a reset or a switched-off login ends its sessions", async () => {
    const { user, firstPassword } = await createUser(t.db, SYSTEM_ACTOR, { name: "Agent", email: "agent@example.com", role: "inbox_agent" });
    const s = await login(t.db, { identifier: "agent@example.com", password: firstPassword });
    if (!s.ok) throw new Error("login failed");
    const { password } = await resetPassword(t.db, SYSTEM_ACTOR, user.id);
    expect(await getSessionUser(t.db, s.token)).toBeNull();
    const s2 = await login(t.db, { identifier: "agent@example.com", password });
    if (!s2.ok) throw new Error("login failed");
    await setUserActive(t.db, SYSTEM_ACTOR, user.id, false);
    expect(await getSessionUser(t.db, s2.token)).toBeNull();
    expect(await login(t.db, { identifier: "agent@example.com", password })).toMatchObject({ ok: false, reason: "inactive" });
  });

  it("never lets a non-owner add users", async () => {
    const { user } = await createUser(t.db, SYSTEM_ACTOR, { name: "Mandir", email: "m@example.com", role: "shareholder", shareholderKey: "mandir" });
    await expect(createUser(t.db, user, { name: "X", email: "x@example.com", role: "owner" })).rejects.toThrow(/owner/);
  });

  it("does not store tokens or passwords in plain text", async () => {
    const rows = await t.db.select().from(users);
    for (const r of rows) expect(r.passwordHash?.startsWith("scrypt$")).toBe(true);
    const sess = await t.db.select().from(sessions);
    for (const s of sess) expect(s.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });
});
