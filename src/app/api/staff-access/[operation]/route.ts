import type { NextRequest } from "next/server";
import { forwardStaffAccess } from "../../../../features/staff-access/gateway";

export async function POST(request: NextRequest, context: RouteContext<"/api/staff-access/[operation]">) {
  return forwardStaffAccess(request, (await context.params).operation);
}
