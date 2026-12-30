import type { NextRequest } from "next/server";
import { forwardCatalog } from "../../../../features/catalog/gateway";

export async function POST(request: NextRequest, context: RouteContext<"/api/catalog/[operation]">) {
  return forwardCatalog(request, (await context.params).operation);
}
