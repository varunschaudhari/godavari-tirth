import { deviceBootstrap } from "@gt/shared/server";
import { db } from "@/lib/db";
import { withDevice } from "@/lib/device-api";

export async function GET(req: Request) {
  return withDevice(req, (ctx) => deviceBootstrap(db(), ctx));
}
