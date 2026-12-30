import type { NextRequest } from "next/server";
import { forwardRecovery } from "../../../../features/staff-recovery/gateway";

export async function POST(request: NextRequest, context: RouteContext<"/api/staff-recovery/[operation]">) {
  return forwardRecovery(request, (await context.params).operation);
}
