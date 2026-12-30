import type { NextRequest } from "next/server";
import { forwardStaffAccounts } from "../../../../features/staff-accounts/gateway";

export async function POST(request: NextRequest, context: RouteContext<"/api/staff-accounts/[operation]">) {
  return forwardStaffAccounts(request, (await context.params).operation);
}
