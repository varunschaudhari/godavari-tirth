import { can, type Permission } from "../auth/permissions";
import type { SessionUser } from "./auth";
import { AuthError } from "./auth";

/** Throws unless the person's role has the permission. Every server function that changes data calls this. */
export function requirePermission(actor: SessionUser, permission: Permission) {
  if (!can(actor.role, permission)) throw new AuthError("Your login isn't allowed to do that.");
}
