import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { fixture } from "../fixtures.ts";

const dishes = () => fixture.items.map(item => ({ ...item, revision: 1 }));
let items = dishes();
const uploads = new Map<string, { id: number; revision: number; owner: string }>();

export function resetCatalog() {
  items = dishes();
  uploads.clear();
}

export const picture = (id: number) => items.find(item => item.id === id)?.photoKey;

// No file bytes reach the mock API. The browser talks to a second origin.
function grant(file: string) {
  return {
    url: "http://127.0.0.1:9081/" + file + "?fixture=1",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  };
}

export async function photos(req: IncomingMessage, send: (body: unknown, status?: number) => void,
  mode: string, role: string, session?: string) {
  const invalid = () => send({ code: "invalid" }, 400);
  if (req.headers["content-type"] !== "application/json" || req.headers.cookie) return invalid();
  let text = "";
  for await (const chunk of req) text += chunk;
  const input = JSON.parse(text);
  const action = req.url?.split("/").at(-1);
  if (action === "download") {
    if (req.headers.authorization) return invalid();
    return send({ items: input.keys.filter((key: string) => items.some(row => row.photoKey === key))
      .map((key: string) => ({ key, ...grant(key + "." + input.variant + ".jpg") })) });
  }
  if (!session || req.headers.authorization !== "Bearer " + session) return send({ code: "invalid_session" }, 401);
  if (role === "Chef") return send({ code: "forbidden" }, 403);
  const pending = uploads.get(input.uploadId);
  if (action === "complete" && pending?.owner !== session) return invalid();
  const { id, revision } = pending ?? input;
  const row = items.find(item => item.id === id);
  if (!row || row.revision !== revision || mode === "photo-conflict") return send({ code: "conflict" }, 409);
  if (action === "prepare") {
    const uploadId = randomUUID();
    uploads.set(uploadId, { id, revision, owner: session });
    if (mode === "photo-untrusted") return send({ uploadId, ...grant("other.pending") });
    return send({ uploadId, ...grant(uploadId + ".pending") });
  }
  if (action === "complete") {
    uploads.delete(input.uploadId);
    if (mode === "photo-error") return invalid();
    row.photoKey = input.uploadId;
  } else if (action === "remove") row.photoKey = null;
  else return invalid();
  send({ id, revision: ++row.revision, photoKey: row.photoKey });
}

export async function catalog(req: IncomingMessage, send: (body: unknown, status?: number) => void,
  mode: string, role: string, session?: string) {
  if (!session || req.headers.authorization !== "Bearer " + session) return send({ code: "invalid_session" }, 401);
  if (role === "Chef") return send({ code: "forbidden" }, 403);
  if (req.url?.endsWith("/state")) return send({ items });
  let data = "";
  for await (const chunk of req) data += chunk;
  const { action, item, id, revision } = JSON.parse(data);
  if (item && ("art" in item || "photoKey" in item)) return send({ code: "invalid" }, 400);
  if (action === "create") {
    const createdId = Math.max(0, ...items.map(row => row.id)) + 1;
    items.push({ ...item, id: createdId, revision: 1 });
    if (mode === "catalog-twins") {
      items.push({ ...item, id: createdId + 1, revision: 1 });
      items.unshift({ ...item, id: createdId + 2, revision: 1 });
    }
    if (mode === "catalog-bad-receipt") return send({ items, createdId: createdId + 1 });
    return send({ items, createdId });
  } else {
    const row = items.find(row => row.id === id);
    if (!row || row.revision !== revision || mode === "catalog-conflict") return send({ code: "conflict" }, 409);
    if (action === "update") Object.assign(row, item, { revision: revision + 1 });
    else if (action === "retire") items = items.filter(existing => existing !== row);
    else return send({ code: "invalid" }, 400);
  }
  send({ items });
}
