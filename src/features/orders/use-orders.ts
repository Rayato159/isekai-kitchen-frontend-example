import { useEffect, useRef, useState } from "react";
import type { Cart } from "../cart/use-cart";
import type { GuestView } from "../visits/use-visit";
import { requestOrders } from "./client";
import { prepare, type Command, type Snapshot } from "./contract";

type Submission = "idle" | "sending" | "uncertain" | "conflict" | "invalid";
type History = { snapshot?: Snapshot; busy: boolean; failed: boolean; placed?: number };

export function useOrders(visit: GuestView, cart: Cart, expire: () => void) {
  const [panel, show] = useState<"cart" | "orders">();
  const [submission, setSubmission] = useState<Submission>("idle");
  const [history, update] = useState<History>({ busy: false, failed: false });
  const pending = useRef<Command | null>(null);
  const active = useRef<AbortController | null>(null);
  const background = useRef<AbortController | null>(null);
  const { tableId, sessionId, context } = visit;
  useEffect(() => () => {
    active.current?.abort();
    background.current?.abort();
  }, []);

  async function read(poll: boolean) {
    if (active.current || (poll && background.current)) return;
    background.current?.abort();
    const controller = new AbortController();
    const slot = poll ? background : active;
    slot.current = controller;
    if (!poll) {
      show("orders");
      update(old => ({ snapshot: old.snapshot, busy: true, failed: false }));
    }
    const result = await requestOrders({ tableId, sessionId }, context, controller.signal);
    if (slot.current === controller) slot.current = null;
    if (controller.signal.aborted) return;
    if (!result.ok) {
      if (result.reason === "expired") expire();
      else if (!poll) update(old => ({ ...old, busy: false, failed: true }));
      return false;
    }
    update(old => ({ ...old, snapshot: result.data, busy: false, failed: false }));
    return true;
  }

  async function submit() {
    if (active.current) return;
    if (!pending.current) {
      if (cart.state !== "ready") return;
      pending.current = prepare(visit, cart.lines, crypto.randomUUID());
      if (!pending.current) {
        cart.back();
        setSubmission("invalid");
        return;
      }
    }
    // A synchronous guard closes the window between two clicks and a render.
    // The server may have committed before a dropped response. Keep this
    // immutable command until a matching receipt or a definitive rejection.
    background.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setSubmission("sending");
    const result = await requestOrders(pending.current, context, controller.signal);
    if (controller.signal.aborted) return;
    active.current = null;
    if (!result.ok && result.reason === "uncertain") {
      setSubmission("uncertain");
      return;
    }
    pending.current = null;
    if (!result.ok) {
      if (result.reason === "expired") return expire();
      cart.back();
      setSubmission(result.reason);
      return;
    }
    cart.clear();
    setSubmission("idle");
    update({ snapshot: result.data, placed: result.data.orderId, busy: false, failed: false });
    show("orders");
  }

  function close() {
    if (submission === "sending") return;
    active.current?.abort();
    active.current = null;
    if (panel === "cart" && !pending.current) {
      setSubmission("idle");
      cart.back();
    }
    show(undefined);
  }

  return {
    panel, close, refresh: () => read(false), pollOrders: () => read(true), history, openCart: () => show("cart"),
    checkout: {
      submission, submit,
      locked: submission === "uncertain" || submission === "sending",
      review: () => { setSubmission("idle"); void cart.review(); },
    },
  };
}

export type Checkout = ReturnType<typeof useOrders>["checkout"];
