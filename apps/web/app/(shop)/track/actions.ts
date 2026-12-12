"use server";

import { trackOrder } from "@gt/shared/server";
import { db } from "@/lib/db";

export type TrackState = { notFound?: boolean; result?: NonNullable<Awaited<ReturnType<typeof trackOrder>>> } | undefined;

export async function trackAction(_: TrackState, form: FormData): Promise<TrackState> {
  const phone = String(form.get("phone") ?? "").slice(0, 20);
  const number = String(form.get("number") ?? "").slice(0, 30);
  if (phone.replace(/\D/g, "").length < 10 || number.length < 5) return { notFound: true };
  const result = await trackOrder(db(), { phone, number });
  return result ? { result } : { notFound: true };
}
