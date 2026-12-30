import type { NextRequest } from "next/server";
import { forwardOrders } from "../../../../features/orders/gateway";

export async function POST(request: NextRequest, context: RouteContext<"/api/orders/[operation]">) {
  return forwardOrders(request, (await context.params).operation);
}
