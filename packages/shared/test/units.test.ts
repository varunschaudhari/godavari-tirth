import { describe, expect, it } from "vitest";
import { can, canUseLocation } from "../src/auth/permissions";
import { batchCode, dailyNumber, istDate, letters } from "../src/codes";
import { formatMoney, splitByPercent } from "../src/money";
import { redact } from "../src/server/audit";
import { hashSecret, passwordProblem, verifySecret } from "../src/server/password";
import { defaultSetting, parseSetting } from "../src/settings";

describe("permissions", () => {
  it("owners can do everything; shareholders only read", () => {
    expect(can("owner", "settings:write")).toBe(true);
    expect(can("shareholder", "stock:read")).toBe(true);
    expect(can("shareholder", "stock:write")).toBe(false);
    expect(can("shareholder", "profit_share:read_own")).toBe(true);
    expect(can("counter_staff", "counter:sell")).toBe(true);
    expect(can("counter_staff", "home:read")).toBe(false);
  });
  it("limits scoped roles to their own locations", () => {
    expect(canUseLocation({ role: "counter_staff", locationIds: ["a"] }, "a")).toBe(true);
    expect(canUseLocation({ role: "counter_staff", locationIds: ["a"] }, "b")).toBe(false);
    expect(canUseLocation({ role: "owner", locationIds: [] }, "b")).toBe(true);
  });
});

describe("codes", () => {
  it("makes GT-YYMMDD-A batch codes in IST", () => {
    // 20:00 UTC on 31 Jul is 01:30 IST on 1 Aug.
    expect(batchCode(new Date("2027-07-31T20:00:00Z"), 0)).toBe("GT-270801-A");
    expect(batchCode(new Date("2027-08-02T05:00:00Z"), 2)).toBe("GT-270802-C");
    expect(letters(25)).toBe("Z");
    expect(letters(26)).toBe("AA");
    expect(dailyNumber("TR", new Date("2027-01-05T06:00:00Z"), 7)).toBe("TR-270105-007");
    expect(istDate(new Date("2026-12-12T19:00:00Z"))).toBe("2026-12-13");
  });
});

describe("money", () => {
  it("formats paise", () => {
    expect(formatMoney(1900)).toBe("₹19");
    expect(formatMoney(199900)).toBe("₹1,999");
    expect(formatMoney(15150)).toBe("₹151.50");
  });
  it("splits profit 25/25/50 with no paisa lost", () => {
    const s = splitByPercent(100001, { mandir: 25, anand: 25, ashaparth: 50 });
    expect(s.mandir + s.anand + s.ashaparth).toBe(100001);
    expect(s.ashaparth).toBeGreaterThanOrEqual(50000);
    expect(() => splitByPercent(100, { a: 50, b: 40 })).toThrow();
  });
});

describe("secrets", () => {
  it("hashes and checks", async () => {
    const h = await hashSecret("tirth-2027-pass");
    expect(await verifySecret("tirth-2027-pass", h)).toBe(true);
    expect(await verifySecret("wrong", h)).toBe(false);
    expect(await verifySecret("x", null)).toBe(false);
  });
  it("checks new passwords", () => {
    expect(passwordProblem("short1")).not.toBeNull();
    expect(passwordProblem("onlyletterslong")).not.toBeNull();
    expect(passwordProblem("kushavarta2027")).toBeNull();
  });
  it("keeps hashes out of the audit log", () => {
    expect(redact({ name: "A", passwordHash: "x", nested: { pinHash: "y" } })).toEqual({ name: "A", passwordHash: "[hidden]", nested: { pinHash: "[hidden]" } });
  });
});

describe("settings", () => {
  it("validates values", () => {
    expect(defaultSetting("kumbh_prasad_online_pack_size")).toBe(5);
    expect(() => parseSetting("payment_mode", "maybe")).toThrow();
    expect(parseSetting("profit_share", defaultSetting("profit_share")).ashaparth).toBe(50);
  });
});
