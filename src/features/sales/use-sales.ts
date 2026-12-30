import { useCallback, useRef, useState } from "react";
import { boundPost } from "../staff-auth/bound-client";
import { useLiveWorkspace, type BoundSession } from "../staff-auth/use-live-workspace";
import { dayWindow, localDay, report, shifts, type Bill, type Report, type Shifts } from "./contract";

type Filter = { by: "shift" | "day"; day: string; shiftId?: string; before?: number };
type View = BoundSession & { filter: Filter; periods: Shifts; summary?: Report; timezone: string };

async function load(session: BoundSession, periods: Shifts, signal: AbortSignal, filter?: Filter): Promise<View> {
  const selected = filter ?? { by: "shift", day: localDay(new Date()) };
  const shiftId = selected.shiftId ?? periods.items[0]?.id;
  const scope = selected.by === "day" ? dayWindow(selected.day) : shiftId ? { shiftId } : undefined;
  const summary = scope && await boundPost("/api/sales/report", { ...scope, before: selected.before },
    report, session.context, signal);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return { actor: session.actor, context: session.context, periods, filter: { ...selected, shiftId }, timezone, summary };
}

export function useSales() {
  const last = useRef<View | undefined>(undefined);
  const [preview, select] = useState<Bill>();
  const clear = useCallback(() => { last.current = undefined; select(undefined); }, []);
  const remember = useCallback((next: View) => { last.current = next; }, []);
  const read = useCallback(async (session: BoundSession, signal: AbortSignal) => {
    const previous = last.current?.context === session.context ? last.current : undefined;
    const periods = await boundPost("/api/sales/shifts", {}, shifts, session.context, signal);
    if (previous) {
      // Closed shifts are immutable. Keep already loaded older choices while the
      // latest shift and its report update without moving the selected period.
      const ids = new Set(periods.items.map(row => row.id));
      const older = previous.periods.items.filter(row => !ids.has(row.id) && row.closedAt);
      if (older.length) {
        periods.items.push(...older);
        periods.next = previous.periods.next;
      }
    }
    return load(session, periods, signal, previous?.filter);
  }, []);
  const state = useLiveWorkspace(read, clear, remember);

  function filter(next: Filter) {
    state.execute(async (previous, signal) => load(previous, previous.periods, signal, next));
  }

  function olderShifts() {
    state.execute(async (previous, signal) => {
      const { next, items } = previous.periods;
      if (!next) return;
      const older = await boundPost("/api/sales/shifts", { before: next }, shifts, previous.context, signal);
      const periods = { items: [...items, ...older.items], next: older.next };
      return { ...previous, periods };
    });
  }

  return { ...state, preview, select, filter, olderShifts };
}
export type SalesState = ReturnType<typeof useSales>;
