import assert from "node:assert/strict";
import { test } from "node:test";
import { orderSignals } from "../src/shared/order-events.ts";

async function read(wire: string) {
  const input = new ReadableStream<Uint8Array>({
    start(out) {
      for (const b of new TextEncoder().encode(wire)) out.enqueue(new Uint8Array([b]));
      out.close();
    },
  });
  const events: string[] = [];
  await input.pipeThrough(orderSignals()).pipeTo(new WritableStream({ write: event => { events.push(event); } }));
  return events;
}

test("only complete ready, refresh and heartbeat frames cross the event gateway", async () => {
  assert.deepEqual(await read("data: ready\r\n\r\n: ping\n\ndata: refresh\n\n"), ["ready", "ping", "refresh"]);
  for (const invalid of ["data: refresh\n\n", "data: ready\n\ndata: ready\n\n", "data: ready\n\nid: extra\n\n",
    "data: ready\n\ndata: private content\n\n", "data: ready\n", "a".repeat(80)]) {
    await assert.rejects(read(invalid));
  }
});
