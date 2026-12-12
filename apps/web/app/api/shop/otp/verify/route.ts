import { z } from "zod";
import { verifyOtp } from "@gt/shared/server";
import { db } from "@/lib/db";
import { shopJson } from "@/lib/shop-api";

export async function POST(req: Request) {
  return shopJson(async () => {
    const { phone, code } = z.object({ phone: z.string().min(10).max(20), code: z.string().regex(/^\d{6}$/, "The code is 6 digits.") }).parse(await req.json());
    const { token } = await verifyOtp(db(), phone, code);
    return { token };
  });
}
