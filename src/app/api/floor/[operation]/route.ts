import type { NextRequest } from "next/server";
import { forwardFloor } from "../../../../features/floor/gateway";

export async function POST(request: NextRequest, context: RouteContext<"/api/floor/[operation]">) {
  return forwardFloor(request, (await context.params).operation);
}
