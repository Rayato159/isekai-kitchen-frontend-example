import type { NextRequest } from "next/server";
import { forwardEnrollment } from "../../../../features/owner-bootstrap/gateway";

export async function POST(request: NextRequest, context: RouteContext<"/api/owner-bootstrap/[operation]">) {
  return forwardEnrollment(request, (await context.params).operation);
}
