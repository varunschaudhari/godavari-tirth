import { eq } from "drizzle-orm";
import { SEED_COMPONENTS, SEED_LOCATIONS, SEED_PACKS } from "../catalogue/seed-data";
import type { Db } from "../db";
import { components, locations, packComponents, packPrices, packs, settings } from "../db/schema";
import { toMinor } from "../money";
import { SETTING_DEFINITIONS } from "../settings";
import { SYSTEM_USER_ID } from "./audit";
import { createUser, findUserByIdentifier, normalisePhone, type NewUserInput, type SessionUser } from "./auth";

/** Idempotent: adds what is missing and leaves anything an owner has changed alone. */
export async function seedBase(db: Db) {
  await db
    .insert(locations)
    .values(SEED_LOCATIONS.map((l) => ({ code: l.code, type: l.type, name: l.name, nameMr: l.nameMr })))
    .onConflictDoNothing({ target: locations.code });

  await db
    .insert(components)
    .values(
      SEED_COMPONENTS.map((c) => ({
        sku: c.sku,
        nameEn: c.en,
        nameMr: c.mr,
        nameHi: c.hi,
        kind: c.kind,
        volumeMl: c.volumeMl ?? null,
        reorderPoint: c.reorderPoint,
      })),
    )
    .onConflictDoNothing({ target: components.sku });

  const compRows = await db.select({ id: components.id, sku: components.sku }).from(components);
  const compBySku = new Map(compRows.map((c) => [c.sku, c.id]));

  for (const p of SEED_PACKS) {
    const inserted = await db
      .insert(packs)
      .values({
        sku: p.sku,
        nameEn: p.en,
        nameMr: p.mr,
        nameHi: p.hi,
        descriptionEn: p.description,
        sortOrder: p.sortOrder,
        isPreorder: p.isPreorder ?? false,
        quoteOnly: p.quoteOnly ?? false,
        minOnlineQty: p.minOnlineQty ?? 1,
        sellsOn: p.sellsOn,
        imagePath: `/packs/${p.image}`,
        customsDescription: "Holy river water for religious use, not for drinking",
      })
      .onConflictDoNothing({ target: packs.sku })
      .returning({ id: packs.id });
    const packId = inserted[0]?.id;
    if (!packId) continue; // already there: owners may have edited it
    await db.insert(packComponents).values(
      p.bom.map((b) => {
        const componentId = compBySku.get(b.sku);
        if (!componentId) throw new Error(`Unknown component ${b.sku} in ${p.sku}`);
        return { packId, componentId, qty: String(b.qty) };
      }),
    );
    await db.insert(packPrices).values(
      p.prices.map((pr) => ({
        packId,
        channel: pr.channel,
        currency: pr.currency,
        country: pr.country ?? null,
        price: toMinor(pr.rupees),
        validFrom: new Date("2026-12-01T00:00:00Z"),
      })),
    );
  }

  await db
    .insert(settings)
    .values(Object.entries(SETTING_DEFINITIONS).map(([key, def]) => ({ key, valueJson: def.default as unknown })))
    .onConflictDoNothing({ target: settings.key });
}

const SYSTEM_ACTOR: SessionUser = {
  id: SYSTEM_USER_ID,
  name: "Setup script",
  role: "owner",
  email: null,
  phone: null,
  locationIds: [],
  partnerId: null,
  shareholderKey: null,
  mustChangePassword: false,
};

/**
 * Example logins for local development only, one per role the brief names.
 * Addresses use example.com and 99999 numbers; never run this on the real server.
 */
export async function seedDemoUsers(db: Db) {
  const [amalner] = await db.select().from(locations).where(eq(locations.code, "AMN-COUNTER"));
  if (!amalner) throw new Error("Run the base seed first");
  type Want = NewUserInput & { name: string; email?: string; phone?: string };
  const wanted: Want[] = [
    { name: "Varun (demo)", email: "varun@example.com", role: "owner" },
    { name: "Ashish (demo)", email: "ashish@example.com", role: "owner" },
    { name: "Mangal Grah Mandir (demo)", email: "mandir@example.com", role: "shareholder", shareholderKey: "mandir" },
    { name: "Anand (demo)", email: "anand@example.com", role: "shareholder", shareholderKey: "anand" },
    { name: "Amalner counter 1 (demo)", phone: "9999900001", role: "counter_staff", locationIds: [amalner.id], language: "mr" },
    { name: "Amalner counter 2 (demo)", phone: "9999900002", role: "counter_staff", locationIds: [amalner.id], language: "mr" },
  ];
  const out: { name: string; login: string; password: string; pin: string }[] = [];
  for (const w of wanted) {
    const login = w.email ?? normalisePhone(w.phone ?? "");
    if (await findUserByIdentifier(db, login)) continue;
    const { firstPassword, pin } = await createUser(db, SYSTEM_ACTOR, w);
    out.push({ name: w.name, login, password: firstPassword, pin });
  }
  return out;
}

export { SYSTEM_ACTOR };
