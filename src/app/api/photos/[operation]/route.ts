import type { NextRequest } from "next/server";
import { photoRequest } from "../../../../features/photos/gateway";

export async function POST(request: NextRequest, context: RouteContext<"/api/photos/[operation]">) {
  return photoRequest(request, (await context.params).operation);
}
