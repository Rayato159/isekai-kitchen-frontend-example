// Deliberately narrow SSE contract. No ids, payloads or server-provided retry values.
export type OrderSignal = "ready" | "refresh" | "ping";

export function orderSignals() {
  let partial = "";
  let started = false;
  return new TransformStream<Uint8Array, OrderSignal>({
    transform(bytes, out) {
      // The wire format is ASCII. Bound a partial frame even across fragmented reads.
      for (const byte of bytes) {
        if (byte > 127 || partial.length >= 64) throw new Error("Invalid event");
        partial += String.fromCharCode(byte);
        if (byte !== 10) continue;
        const frame = partial.replaceAll("\r\n", "\n");
        if (!frame.endsWith("\n\n")) continue;
        partial = "";
        const data = frame.slice(0, -2);
        if (data === "data: ready" && !started) {
          started = true;
          out.enqueue("ready");
        } else if (started && data === "data: refresh") out.enqueue("refresh");
        else if (started && data === ": ping") out.enqueue("ping");
        else throw new Error("Invalid event");
      }
    },
    flush() {
      if (partial || !started) throw new Error("Incomplete event");
    },
  });
}
