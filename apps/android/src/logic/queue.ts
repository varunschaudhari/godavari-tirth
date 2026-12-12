import type { SyncEvent, SyncResult } from "@gt/shared/contracts";

export type QueuedEvent = { clientUuid: string; userId: string; kind: SyncEvent["kind"]; body: SyncEvent; createdAt: string; status: "queued" | "error"; error: string | null };

/**
 * Events go to the server in the order they were made, grouped by the staff member who made them,
 * because each request is signed with that person's own sign-in.
 */
export function batchesToSend(queue: QueuedEvent[], max = 200): { userId: string; events: QueuedEvent[] }[] {
  const pending = queue.filter((q) => q.status === "queued").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const out: { userId: string; events: QueuedEvent[] }[] = [];
  for (const q of pending) {
    const last = out[out.length - 1];
    if (last && last.userId === q.userId && last.events.length < max) last.events.push(q);
    else out.push({ userId: q.userId, events: [q] });
  }
  return out;
}

/** What to do with each queued event after the server answered: drop it, or keep it with the server's reason. */
export function applyResults(results: SyncResult[]): { done: string[]; failed: { clientUuid: string; message: string }[] } {
  const done: string[] = [];
  const failed: { clientUuid: string; message: string }[] = [];
  for (const r of results) {
    if (r.status === "ok" || r.status === "duplicate") done.push(r.clientUuid);
    else failed.push({ clientUuid: r.clientUuid, message: r.message ?? "Refused by the server" });
  }
  return { done, failed };
}
