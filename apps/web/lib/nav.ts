import { can, type Permission, type Role } from "@gt/shared";

export type NavItem = { href: string; label: string; mr: string; permission: Permission; soon?: boolean };
export type NavGroup = { title: string; items: NavItem[] };

/** The admin's 11 areas from the spec. Items marked soon come in later pull requests. */
export const NAV: NavGroup[] = [
  { title: "Home", items: [{ href: "/admin", label: "Home", mr: "मुख्य", permission: "home:read" }] },
  {
    title: "Orders",
    items: [
      { href: "/admin/orders", label: "Orders", mr: "ऑर्डर", permission: "orders:read", soon: true },
      { href: "/admin/preorders", label: "Pre-orders", mr: "आगाऊ नोंदणी", permission: "preorders:read", soon: true },
      { href: "/admin/customers", label: "Customers", mr: "ग्राहक", permission: "customers:read", soon: true },
    ],
  },
  { title: "Inbox", items: [{ href: "/admin/inbox", label: "Inbox", mr: "संदेश", permission: "inbox:read", soon: true }] },
  {
    title: "Catalogue",
    items: [
      { href: "/admin/packs", label: "Packs", mr: "संच", permission: "catalogue:read" },
      { href: "/admin/materials", label: "Packing materials", mr: "पॅकिंग साहित्य", permission: "materials:read" },
    ],
  },
  {
    title: "Production",
    items: [
      { href: "/admin/collections", label: "Collections", mr: "जल संकलन", permission: "production:read" },
      { href: "/admin/batches", label: "Batches", mr: "बॅच", permission: "production:read" },
      { href: "/admin/packing", label: "Packing runs", mr: "पॅकिंग", permission: "production:read" },
    ],
  },
  {
    title: "Stock",
    items: [
      { href: "/admin/stock", label: "Stock", mr: "साठा", permission: "stock:read", soon: true },
      { href: "/admin/transfers", label: "Transfers", mr: "हस्तांतरण", permission: "stock:read", soon: true },
      { href: "/admin/locations", label: "Locations", mr: "ठिकाणे", permission: "stock:read", soon: true },
    ],
  },
  { title: "Counters", items: [{ href: "/admin/counters", label: "Live counters", mr: "काउंटर", permission: "counters:read", soon: true }] },
  {
    title: "Settings",
    items: [
      { href: "/admin/users", label: "Users and devices", mr: "वापरकर्ते", permission: "users:read" },
      { href: "/admin/approvals", label: "Approvals", mr: "मंजुरी", permission: "approvals:decide" },
      { href: "/admin/settings", label: "Settings", mr: "सेटिंग्ज", permission: "settings:read" },
      { href: "/admin/audit", label: "Audit log", mr: "नोंदी", permission: "audit:read" },
    ],
  },
];

export function navFor(role: Role): NavGroup[] {
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => can(role, i.permission)) })).filter((g) => g.items.length > 0);
}
