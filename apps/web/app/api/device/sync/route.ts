import { syncDevice } from "@gt/shared/server";
import { db } from "@/lib/db";
import { withDevice } from "@/lib/device-api";

export async function POST(req: Request) {
  return withDevice(req, async (ctx) => syncDevice(db(), ctx, await req.json()));
}
