import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { schema } from "@gt/shared/db";
import { getSetting } from "@gt/shared/server";
import { db } from "@/lib/db";

/** A creator's or video's short link (godavaritirth.in/r/KUMBH01): remembers the code for checkout, then opens the shop. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug.toUpperCase().slice(0, 40);
  const res = NextResponse.redirect(new URL("/shop", req.url));
  const [c] = await db().select({ id: schema.campaigns.id }).from(schema.campaigns).where(eq(schema.campaigns.linkSlug, slug)).limit(1);
  if (c) {
    const days = await getSetting(db(), "influencer_link_days");
    res.cookies.set("gt_ref", slug, { maxAge: days * 86_400, path: "/", sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
  }
  return res;
}
