import { z } from "zod";
import { empty } from "../../shared/auth-contract.ts";

const id = z.guid().lowercase();
const openedAt = z.iso.datetime();
export const tableNumber = z.int().min(1).max(9999);
const session = z.strictObject({ id, openedAt, orderCount: z.int().nonnegative() });
export const table = z.strictObject({ id, number: tableNumber, session: session.nullable() });
export type Table = z.infer<typeof table>;

export const state = z.strictObject({
  shift: z.strictObject({ id, openedAt }).nullable(),
  tables: z.array(table).max(9999),
}).refine(({ tables, shift }) => {
  const sessions = new Set<string>();
  const numbers = new Set<number>();
  const ids = new Set<string>();
  for (const table of tables) {
    if (numbers.has(table.number) || ids.has(table.id)) return false;
    numbers.add(table.number);
    ids.add(table.id);
    if (table.session) {
      if (!shift || sessions.has(table.session.id)) return false;
      sessions.add(table.session.id);
    }
  }
  return true;
});
export type FloorState = z.infer<typeof state>;

export const command = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("openShift") }),
  z.strictObject({ action: z.literal("closeShift"), shiftId: id }),
  z.strictObject({ action: z.literal("addTable"), number: tableNumber }),
  z.strictObject({ action: z.literal("archiveTable"), tableId: id }),
  z.strictObject({ action: z.literal("openTable"), tableId: id, shiftId: id }),
  z.strictObject({ action: z.literal("closeEmpty"), tableId: id, sessionId: id }),
]);
export type Command = z.infer<typeof command>;
export const operation = z.enum(["state", "command"]);
export const requests = { state: empty, command };

// A response to a different command must never become a confirmation or a printed QR.
export function reflects(result: FloorState, sent: Command) {
  switch (sent.action) {
    case "openShift": return !!result.shift;
    case "closeShift": return !result.shift;
    case "addTable": return result.tables.some(t => t.number === sent.number && !t.session);
    case "archiveTable": return !result.tables.some(t => t.id === sent.tableId);
    case "openTable": return result.shift?.id === sent.shiftId &&
      result.tables.some(t => t.id === sent.tableId && !!t.session);
    case "closeEmpty": return result.tables.some(t => t.id === sent.tableId && !t.session);
  }
}
