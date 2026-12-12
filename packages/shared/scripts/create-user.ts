/**
 * Add a real login from the server shell, e.g. the first owner:
 *   pnpm --filter @gt/shared user:create --name "Varun" --role owner --email you@yourdomain
 *   pnpm --filter @gt/shared user:create --name "Counter 1" --role counter_staff --phone 98xxxxxxxx --location AMN-COUNTER
 * Prints the first password (and PIN) once; the person changes the password at first sign-in.
 */
import { parseArgs } from "node:util";
import { inArray } from "drizzle-orm";
import { ROLES, type Role } from "../src/constants";
import { createDb } from "../src/db";
import { locations } from "../src/db/schema";
import { createUser } from "../src/server/auth";
import { SYSTEM_ACTOR } from "../src/server/seed";

const { values } = parseArgs({
  options: {
    name: { type: "string" },
    role: { type: "string" },
    email: { type: "string" },
    phone: { type: "string" },
    location: { type: "string", multiple: true },
    shareholder: { type: "string" },
    language: { type: "string" },
  },
});
if (!values.name || !values.role) throw new Error("--name and --role are required");
if (!ROLES.includes(values.role as Role)) throw new Error(`--role must be one of ${ROLES.join(", ")}`);
const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL");

const { db, close } = createDb(url, { max: 1 });
const locs = values.location?.length ? await db.select().from(locations).where(inArray(locations.code, values.location)) : [];
if (values.location && locs.length !== values.location.length) throw new Error("Unknown location code");
const { user, firstPassword, pin } = await createUser(db, SYSTEM_ACTOR, {
  name: values.name,
  role: values.role as Role,
  email: values.email,
  phone: values.phone,
  locationIds: locs.map((l) => l.id),
  shareholderKey: values.shareholder as "mandir" | "anand" | "ashaparth" | undefined,
  language: (values.language as "mr" | "hi" | "en" | undefined) ?? "en",
});
console.info(`Added ${user.name} (${user.role}). First password: ${firstPassword}  PIN: ${pin}`);
console.info("Pass these on privately; the password must be changed at first sign-in.");
await close();
