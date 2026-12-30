// Per request only. Never pass a URL, request body or credential to the timer.
export class UpstreamTiming {
  private readonly start = performance.now();
  private sent = this.start;
  private received?: number;

  sending() {
    this.sent = performance.now();
  }

  receivedBody() {
    this.received = performance.now();
  }

  fields() {
    const end = performance.now();
    const received = this.received ?? end;
    return {
      duration_ms: Math.round(end - this.start),
      upstream_ms: Math.round(received - this.sent),
      validation_ms: this.received === undefined ? undefined : Math.round(end - received + this.sent - this.start),
    };
  }

  // Timings are generated here. Do not reflect arbitrary upstream headers.
  addTo(headers: Headers) {
    if (this.received === undefined) return;
    const api = this.received - this.sent;
    const processing = performance.now() - this.start - api;
    headers.set("Server-Timing", "api;dur=" + api.toFixed(2) + ", bff;dur=" + processing.toFixed(2));
  }
}
