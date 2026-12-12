import type { Role } from "../constants";

/**
 * Permissions from the spec's "Roles and permissions" table.
 * A permission is "<area>:<read|write|...>". Owners hold every permission.
 */
export const PERMISSIONS = [
  "home:read",
  "orders:read",
  "orders:write",
  "orders:refund",
  "preorders:read",
  "preorders:write",
  "customers:read",
  "inbox:read",
  "inbox:write",
  "broadcasts:send",
  "catalogue:read",
  "catalogue:write",
  "materials:read",
  "materials:write",
  "production:read",
  "production:write",
  "stock:read",
  "stock:write",
  "stock:write_off",
  "locations:write",
  "shipping:read",
  "shipping:write",
  "counters:read",
  "counters:write",
  "counter:sell",
  "stall:supervise",
  "collection:log",
  "channels:read",
  "channels:write",
  "partners:read",
  "partners:write",
  "partner:self",
  "money:read",
  "money:write",
  "profit_share:read_own",
  "reports:read",
  "users:read",
  "users:write",
  "settings:read",
  "settings:write",
  "approvals:decide",
  "audit:read",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: PERMISSIONS,
  // Mandir and Anand: read-only sales by channel and location, stock, their own profit share and payouts.
  shareholder: ["home:read", "orders:read", "stock:read", "counters:read", "reports:read", "profit_share:read_own", "catalogue:read"],
  ops_manager: [
    "home:read",
    "orders:read",
    "orders:write",
    "preorders:read",
    "customers:read",
    "catalogue:read",
    "materials:read",
    "materials:write",
    "production:read",
    "production:write",
    "stock:read",
    "stock:write",
    "shipping:read",
    "shipping:write",
    "counters:read",
    "counters:write",
    "counter:sell",
    "stall:supervise",
  ],
  packer: ["shipping:read", "shipping:write", "orders:read", "catalogue:read"],
  inbox_agent: ["inbox:read", "inbox:write", "customers:read", "orders:read", "orders:write", "catalogue:read"],
  counter_staff: ["counter:sell", "catalogue:read"],
  stall_supervisor: ["counter:sell", "stall:supervise", "catalogue:read"],
  crew_lead: ["collection:log"],
  partner: ["partner:self", "catalogue:read"],
};

/** Roles that sign in to the web admin (others use the Android app). */
export const WEB_ROLES: readonly Role[] = ["owner", "shareholder", "ops_manager", "packer", "inbox_agent", "partner"];
/** Roles that sign in to the Android app. */
export const ANDROID_ROLES: readonly Role[] = ["ops_manager", "counter_staff", "stall_supervisor", "crew_lead"];
/** Roles limited to their own locations. */
export const LOCATION_SCOPED_ROLES: readonly Role[] = ["counter_staff", "stall_supervisor", "crew_lead", "partner"];

export const ROLE_LABELS: Record<Role, { en: string; mr: string }> = {
  owner: { en: "Owner", mr: "मालक" },
  shareholder: { en: "Shareholder (read-only)", mr: "भागीदार (फक्त पाहणे)" },
  ops_manager: { en: "Ops manager", mr: "ऑपरेशन्स व्यवस्थापक" },
  packer: { en: "Packer", mr: "पॅकिंग कर्मचारी" },
  inbox_agent: { en: "Inbox agent", mr: "ग्राहक सेवा" },
  counter_staff: { en: "Counter or stall staff", mr: "काउंटर कर्मचारी" },
  stall_supervisor: { en: "Stall supervisor", mr: "स्टॉल पर्यवेक्षक" },
  crew_lead: { en: "Collection crew lead", mr: "जल संकलन प्रमुख" },
  partner: { en: "Partner (consignment)", mr: "भागीदार दुकान/मंदिर" },
};

export function can(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function permissionsFor(role: Role): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

/** Whether a user may act on a location: unscoped roles act everywhere, scoped roles only on their own. */
export function canUseLocation(user: { role: Role; locationIds: readonly string[] }, locationId: string): boolean {
  if (!LOCATION_SCOPED_ROLES.includes(user.role)) return true;
  return user.locationIds.includes(locationId);
}
