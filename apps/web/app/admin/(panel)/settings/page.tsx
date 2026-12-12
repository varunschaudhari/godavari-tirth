import type { Metadata } from "next";
import { SETTING_DEFINITIONS, parseSetting, defaultSetting, type SettingKey } from "@gt/shared";
import { schema } from "@gt/shared/db";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Settings · Godavari Tirth admin" };

function show(value: unknown): string {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value, null, 1).replace(/[{}"]/g, "").replace(/\n\s*/g, " ").trim();
}

export default async function SettingsPage() {
  await requireUser("settings:read");
  const rows = await db().select().from(schema.settings);
  const stored = new Map(rows.map((r) => [r.key, r.valueJson]));
  const keys = Object.keys(SETTING_DEFINITIONS) as SettingKey[];

  return (
    <>
      <h1>Settings</h1>
      <p className="muted">
        These hold the defaults picked for the spec&apos;s open questions. Each one can change later; changes marked “second owner” wait
        for the other owner to confirm. Editing comes with the approvals screen in a later update.
      </p>
      <section className="card">
        <table className="data">
          <thead>
            <tr>
              <th>Setting</th>
              <th>Value now</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {keys.map((key) => {
              const def = SETTING_DEFINITIONS[key];
              let value: unknown;
              try {
                value = stored.has(key) ? parseSetting(key, stored.get(key)) : defaultSetting(key);
              } catch {
                value = defaultSetting(key);
              }
              return (
                <tr key={key}>
                  <td>
                    {def.label}
                    <div className="muted small">{key}</div>
                  </td>
                  <td>{show(value)}</td>
                  <td>{def.needsSecondOwner && <span className="badge">second owner</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}
