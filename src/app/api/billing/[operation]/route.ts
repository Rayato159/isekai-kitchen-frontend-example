import type { NextRequest } from "next/server";
import { forwardBilling } from "../../../../features/billing/gateway";

export async function POST(request: NextRequest, context: RouteContext<"/api/billing/[operation]">) {
  return forwardBilling(request, (await context.params).operation);
}
