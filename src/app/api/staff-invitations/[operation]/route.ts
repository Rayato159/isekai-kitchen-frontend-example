import type { NextRequest } from "next/server";
import { forwardInvitation } from "../../../../features/staff-invitations/gateway";

export async function POST(request: NextRequest, context: RouteContext<"/api/staff-invitations/[operation]">) {
  return forwardInvitation(request, (await context.params).operation);
}
