"use client";

import { useEffect, useRef, useState } from "react";
import { menuSchema } from "../menu/contract";
import type { Dish, Menu } from "../menu/menu";
import { acceptMenu, addLine, compareMenu, editLine, totalSatang, type Line } from "./cart";

type Stage = "editing" | "checking" | "review" | "error";
type Check = { source: Menu | null; menu: Menu | null; stage: Stage };

// The visit page keys this component by the guest binding. Notes stay in this
// tab's memory and are never sent while reviewing a public menu.
export function useCart(source: Menu | null) {
  const [lines, setLines] = useState<Line[]>([]);
  const [check, setCheck] = useState<Check>();
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  // An independent menu refresh invalidates an earlier review, even if its
  // network response arrives after the refresh.
  const current = check?.source === source ? check : undefined;
  const menu = current?.menu ?? source;
  const changes = compareMenu(lines, menu);
  const stage = current?.stage ?? "editing";
  const state = stage !== "review" ? stage
    : changes.some(c => c === "sold" || c === "removed") ? "blocked"
    : changes.includes("changed") ? "changed" : "ready";

  function reset(stage: Stage) {
    pending.current?.abort();
    pending.current = null;
    setCheck({ source, menu, stage });
  }

  function replace(next: Line[] | null, stage: Stage = "editing") {
    if (!next) return false;
    reset(stage);
    setLines(next);
    return true;
  }

  async function readMenu(review: boolean) {
    if (review) {
      if (!lines.length) return;
      reset("checking");
    } else if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]);
    try {
      const result = await fetch("/api/menu", { cache: "no-store", credentials: "omit", signal });
      if (!result.ok) throw new Error("Menu unavailable");
      const fresh = menuSchema.parse(await result.json());
      signal.throwIfAborted();
      // Keep the reviewed offers and compare the new menu against them.
      // Only a deliberate review can make an editing basket ready.
      setCheck(previous => ({
        source, menu: fresh,
        stage: review ? "review" : previous?.source === source ? previous.stage : "editing",
      }));
      return true;
    } catch {
      if (controller.signal.aborted) return;
      if (review) setCheck({ source, menu, stage: "error" });
      return false;
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }

  return {
    lines, menu, changes, state, review: () => readMenu(true), pollMenu: () => readMenu(false),
    busy: state === "checking",
    count: lines.reduce((sum, line) => sum + line.quantity, 0),
    total: totalSatang(lines),
    add: (dish: Dish, quantity: number, note: string) => replace(addLine(lines, dish, quantity, note)),
    edit: (index: number, quantity: number, note: string) => replace(editLine(lines, index, quantity, note)),
    remove: (index: number) => replace(lines.filter((_, i) => i !== index)),
    accept: () => state === "changed" && replace(acceptMenu(lines, menu), "review"),
    clear: () => replace([]),
    back: () => reset("editing"),
  } as const;
}

export type Cart = ReturnType<typeof useCart>;
