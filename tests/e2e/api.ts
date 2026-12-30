import { createServer, type ServerResponse } from "node:http";
import { cookFixtureOrder } from "./orders-api.ts";
import { fixture } from "../fixtures.ts";
import { picture } from "./catalog-api.ts";
import { staff, resetStaff } from "./staff-api.ts";
import { enrollment, resetEnrollment } from "./enrollment-api.ts";

let mode = "ok";
const accountOperations: string[] = [];
let streams = false;
const listeners = new Set<ServerResponse>();
createServer((request, response) => {
  const path = request.url;
  if (path === "/") return response.end("ready");
  // Only record operation names. Never retain cookies, headers, or payloads.
  if (path === "/account-operations") return response.end(JSON.stringify(accountOperations));
  const operation = path?.match(/^\/api\/v1\/staff-accounts\/(list|audit|start|finish)$/);
  if (operation) accountOperations.push(operation[1]);
  if (request.method === "POST" && path?.startsWith("/mode/")) {
    if (path === "/mode/stream-on") {
      streams = true;
      return response.end();
    }
    if (path === "/mode/stream-cook" || path === "/mode/stream-refresh") {
      if (path === "/mode/stream-cook") cookFixtureOrder();
      for (const client of listeners) client.write("data: refresh\n\n");
      return response.end();
    }
    mode = path.slice(6);
    if (mode === "owner") resetEnrollment();
    if (mode === "staff") {
      streams = false;
      for (const client of listeners) client.end();
      listeners.clear();
      accountOperations.length = 0;
      resetStaff();
    }
    return response.end();
  }
  const id = request.headers["x-request-id"];
  if (path?.match(/^\/api\/v1\/(queue\/(device-)?events|orders\/events)$/)) {
    request.resume();
    if (!streams || !request.headers.authorization || request.headers.accept !== "text/event-stream" ||
      request.headers["x-staff-context"] || request.headers["x-guest-context"] || request.headers["x-kitchen-context"]) {
      response.writeHead(503);
      return response.end();
    }
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.write("data: ready\n\n: ping\n\n");
    listeners.add(response);
    response.on("close", () => listeners.delete(response));
    return;
  }
  if (path?.match(/^\/api\/v1\/(staff-(auth|access|invitations|accounts|recovery)|kitchen-devices|photos|sales|billing|queue|catalog|floor|visits|orders)\//) &&
      typeof id === "string" && /^[0-9a-f-]{36}$/.test(id)) {
    void staff(request, response, mode);
    return;
  }
  if (path?.startsWith("/api/v1/owner-bootstrap/") && typeof id === "string" && /^[0-9a-f-]{36}$/.test(id)) {
    void enrollment(request, response, mode);
    return;
  }
  if (path !== "/api/v1/menu" || typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) {
    response.writeHead(400);
    return response.end();
  }
  response.setHeader("content-type", "application/json");
  if (mode === "error") {
    response.writeHead(503);
    return response.end("upstream error detail");
  }
  const items = mode === "empty" ? [] : fixture.items.map(item => {
    if (item.id !== 1) return item;
    if (mode === "cart-price") return { ...item, priceSatang: 13009 };
    if (mode === "cart-renamed") return { ...item, nameTh: "ผัดไทยกุ้งแม่น้ำ" };
    if (mode === "cart-sold") return { ...item, available: false };
    if (picture(item.id)) return { ...item, photoKey: picture(item.id) };
    return item;
  });
  response.end(JSON.stringify({ ...fixture, items }));
}).listen(18432, "127.0.0.1");
