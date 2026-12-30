import type { NextRequest } from "next/server";
import { forwardDevice } from "../../../../features/kitchen-devices/gateway";

export async function POST(request: NextRequest, context: RouteContext<"/api/kitchen-devices/[operation]">) {
  return forwardDevice(request, (await context.params).operation);
}
