import type { NextRequest } from "next/server";
import { forwardQueue } from "../../../../features/queue/gateway";

export async function POST(request: NextRequest, context: RouteContext<"/api/queue/[operation]">) {
  return forwardQueue(request, (await context.params).operation);
}
