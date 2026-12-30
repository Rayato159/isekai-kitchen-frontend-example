import "server-only";
import pino from "pino";

const levels = ["debug", "info", "warn", "error"];
const requested = process.env.LOG_LEVEL ?? "info";

export const logger = pino({
  level: levels.includes(requested) ? requested : "info",
  base: { service: "isekai-web" },
  timestamp: pino.stdTimeFunctions.isoTime,
});
