import { z } from "zod";
import { normalisePhone, requestOtp } from "@gt/shared/server";
import { db } from "@/lib/db";
import { otpSender, showDevOtp } from "@/lib/shop";
import { shopJson } from "@/lib/shop-api";
import type { DevOtpSender } from "@gt/shared/server";

export async function POST(req: Request) {
  return shopJson(async () => {
    const { phone } = z.object({ phone: z.string().min(10).max(20) }).parse(await req.json());
    const sender = otpSender();
    await requestOtp(db(), sender, phone);
    // Development only: show the code so the shop can be tried without WhatsApp.
    const devCode = showDevOtp() && sender.name === "dev" ? (sender as DevOtpSender).sent.get(normalisePhone(phone)) : undefined;
    return { ok: true, ...(devCode ? { devCode } : {}) };
  });
}
