import { deviceReceiveTransfer } from "@gt/shared/server";
import { db } from "@/lib/db";
import { withDevice } from "@/lib/device-api";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withDevice(req, async (ctx) => {
    const t = await deviceReceiveTransfer(db(), ctx, id, await req.json());
    return { ok: true, number: t.number };
  });
}
