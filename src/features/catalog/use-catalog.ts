import { useCallback, useState } from "react";
import { boundPost, staffIssue } from "../staff-auth/bound-client";
import { useLiveWorkspace, type BoundSession } from "../staff-auth/use-live-workspace";
import { changePhoto } from "../photos/client";
import { catalogReceipt, command, menuFields, reflects, sameDetails, state, type Command, type Row } from "./contract";

type View = BoundSession & { items: Row[] };
export type Prompt = { action: "create" } | { action: "update" | "retire"; row: Row; detailsSaved?: boolean };
export type PhotoEdit = { file: File | null; failed: (issue: "invalid" | "retry") => void };
type Review = Prompt & { context: BoundSession["context"] };

async function read({ actor, context }: BoundSession, signal: AbortSignal): Promise<View> {
  const catalog = await boundPost("/api/catalog/state", {}, state, context, signal);
  return { actor, context, ...catalog };
}

function matches(view: View, prompt: Review) {
  if (view.context !== prompt.context) return false;
  return prompt.action === "create" ||
    view.items.some(x => x.id === prompt.row.id && x.revision === prompt.row.revision);
}

// A create may return several identical dishes. Only the server-assigned ID
// and revision from this command are valid for the follow-up photo request.
async function saveDetails(previous: View, target: Review, input: Command, signal: AbortSignal) {
  const sent = command.parse(input);
  if (sent.action === "update" && target.action === "update" && sameDetails(target.row, sent.item)) {
    return { next: previous, row: target.row };
  }
  const result = await boundPost("/api/catalog/command", sent, catalogReceipt, target.context, signal);
  if (!reflects(result, sent) || previous.items.some(row => row.id === result.createdId)) {
    throw new Error("Invalid catalog receipt");
  }
  const id = sent.action === "create" ? result.createdId : sent.id;
  return { next: { ...previous, items: result.items }, row: result.items.find(item => item.id === id) };
}

export function useCatalog() {
  const [review, select] = useState<Review>();
  const close = useCallback(() => select(undefined), []);
  const { view, busy, ready, live, refresh, execute, notice, notify } = useLiveWorkspace(read, close);

  function save(target: Review, input: Command, photo?: PhotoEdit) {
    execute(async (previous, signal) => {
      if (!matches(previous, target)) {
        notify("conflict");
        return;
      }
      let committed: View | undefined;
      try {
        const { next, row } = await saveDetails(previous, target, input, signal);
        if (signal.aborted) return;
        let items = next.items;
        if (photo && row) {
          committed = next;
          // Keep the same form mounted after a partial save. A user retry is
          // now an edit of the committed row, never another create.
          if (next !== previous) select({ action: "update", row, context: target.context, detailsSaved: true });
          const result = await changePhoto(row, photo.file, target.context, signal);
          if (signal.aborted) return;
          if (!result) { photo.failed("invalid"); return next; }
          items = items.map(entry => entry.id === result.id ? { ...entry, ...result } : entry);
        }
        close();
        notify("saved");
        return { ...next, items };
      } catch (error) {
        if (signal.aborted) return;
        const issue = staffIssue(error);
        if (photo && committed && issue === "unavailable") {
          // A lost completion response may have committed. Read once under
          // the same session so a changed revision blocks further writes.
          let current: View;
          try {
            current = await read(committed, signal);
          } catch (readError) {
            if (signal.aborted || staffIssue(readError) !== "unavailable") throw readError;
            // Keep the acknowledged dish and pending photo when the network
            // drops. The workspace disables saving until a fresh read succeeds.
            notify("unavailable");
            current = committed;
          }
          if (!signal.aborted) photo.failed("retry");
          return current;
        }
        if (issue !== "conflict") throw error;
        notify("conflict");
        return read(previous, signal);
      }
    });
  }

  function open(prompt: Prompt) {
    if (view && !busy && ready) {
      notify(undefined);
      select({ ...prompt, context: view.context });
    }
  }
  function toggle(row: Row) {
    if (!view) return;
    const { id, revision } = row;
    save({ action: "update", row, context: view.context },
      { action: "update", id, revision, item: { ...menuFields(row), available: !row.available } });
  }

  // Keep the original row and its revision mounted while the user types. A
  // changed or removed dish requires an explicit return to the latest list.
  const conflict = !busy && !!review && (!view || !matches(view, review) || notice === "conflict");
  return {
    view, busy, ready, live, open, toggle, refresh, review, notice, conflict, close,
    submit: (input: Command, photo?: PhotoEdit) => { if (review && !conflict) save(review, input, photo); },
  };
}
