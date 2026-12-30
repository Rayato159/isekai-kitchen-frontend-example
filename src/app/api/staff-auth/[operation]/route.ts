import type { NextRequest } from "next/server";
import { forwardStaffAuth } from "../../../../features/staff-auth/gateway";

export async function POST(request: NextRequest, context: RouteContext<"/api/staff-auth/[operation]">) {
  return forwardStaffAuth(request, (await context.params).operation);
}
