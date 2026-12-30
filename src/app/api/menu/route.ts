import { randomUUID } from "node:crypto";
import { loadMenu } from "../../../features/menu/load-menu";
import { reply } from "../../../shared/auth-gateway";
import { UpstreamTiming } from "../../../shared/upstream-timing";

// Re-read public prices without navigating or sending the basket to the server.
export async function GET() {
  const id = randomUUID();
  const timing = new UpstreamTiming();
  const menu = await loadMenu(id, timing);
  const response = menu ? reply(id, menu) : reply(id, { code: "unavailable" }, 503);
  timing.addTo(response.headers);
  return response;
}
