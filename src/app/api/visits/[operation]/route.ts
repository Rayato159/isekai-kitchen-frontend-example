import type { NextRequest } from "next/server";
import { forwardVisit } from "../../../../features/visits/gateway";

export async function POST(request: NextRequest, context: RouteContext<"/api/visits/[operation]">) {
  return forwardVisit(request, (await context.params).operation);
}
