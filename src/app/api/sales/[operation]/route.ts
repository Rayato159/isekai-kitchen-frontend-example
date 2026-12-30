import type { NextRequest } from "next/server";
import { forwardSales } from "../../../../features/sales/gateway";

export async function POST(request: NextRequest, context: RouteContext<"/api/sales/[operation]">) {
  return forwardSales(request, (await context.params).operation);
}
