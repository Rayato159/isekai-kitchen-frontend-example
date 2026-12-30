import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";

const opened = () => ({ id: randomUUID(), openedAt: new Date().toISOString() });
type Interval = ReturnType<typeof opened>;
type Table = { id: string; number: number; session: (Interval & { orderCount: number }) | null };
let tables: Table[] = [];
let shift: Interval | null = null;

export const floorState = () => ({ shift, tables });

export function resetFloor() {
  tables = [];
  shift = null;
}

export async function floor(req: IncomingMessage, send: (data: unknown, status?: number) => void,
  mode: string, role: string, session?: string) {
  if (!session || req.headers.authorization !== "Bearer " + session) return send({ code: "invalid_session" }, 401);
  if (role === "Chef") return send({ code: "forbidden" }, 403);
  if (req.url?.endsWith("/state")) return send({ shift, tables });
  const conflict = () => send({ code: "conflict" }, 409);
  if (mode === "floor-conflict") return conflict();
  let body = "";
  for await (const chunk of req) body += chunk;
  const { action, number, tableId, shiftId, sessionId } = JSON.parse(body);
  const row = tables.find(t => t.id === tableId);
  switch (action) {
    case "openShift":
      if (shift) return conflict();
      shift = opened();
      break;
    case "closeShift":
      if (!shift || shift.id !== shiftId || tables.some(t => t.session)) return conflict();
      shift = null;
      break;
    case "addTable":
      if (tables.some(t => t.number === number)) return conflict();
      tables.push({ number, id: randomUUID(), session: null });
      break;
    case "archiveTable":
      if (!row || row.session) return conflict();
      tables = tables.filter(t => t !== row);
      break;
    case "openTable":
      if (!shift || shift.id !== shiftId || !row || row.session) return conflict();
      row.session = { ...opened(), orderCount: 0 };
      break;
    case "closeEmpty":
      if (!row?.session || row.session.id !== sessionId || row.session.orderCount) return conflict();
      row.session = null;
      break;
    default: return send({ code: "invalid" }, 400);
  }
  send({ shift, tables });
}
