/**
 * Structured server logs: one JSON line per event, readable in Vercel's Logs tab.
 *
 * Only safe fields are written: ids, step names, error kinds, statuses and a
 * short message. Never API keys, website text, AI answers or personal data.
 * Messages are cut short and anything that looks like a key is masked.
 */

export type LogFields = {
  event: string;
  auditId?: string;
  step?: string;
  /** e.g. "quota", "timeout", "thin_site", "tavily_401". */
  kind?: string;
  status?: number;
  message?: string;
  waitSeconds?: number;
  route?: string;
};

const SECRET_LIKE = /(AIza[0-9A-Za-z_-]{10,}|sb_(secret|publishable)_[0-9A-Za-z_-]+|eyJ[0-9A-Za-z_-]{8,}\.[0-9A-Za-z_.-]+|tvly-[0-9A-Za-z-]+|(key|token|secret)=[^&\s]+)/gi;

/** Short, key-free version of a message. */
export function safeMessage(text: string | undefined, max = 200): string | undefined {
  if (!text) return undefined;
  return text.replace(SECRET_LIKE, "[redacted]").replace(/\s+/g, " ").slice(0, max);
}

function write(level: "info" | "warn" | "error", fields: LogFields) {
  const line = JSON.stringify({ level, at: new Date().toISOString(), ...fields, message: safeMessage(fields.message) });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else if (process.env.MARCO_LOG_INFO) console.log(line);
}

export const log = {
  info: (f: LogFields) => write("info", f),
  warn: (f: LogFields) => write("warn", f),
  error: (f: LogFields) => write("error", f),
};

/** A short machine-readable kind for an error, without its details. */
export function errorKind(err: unknown): string {
  if (!err || typeof err !== "object") return "unknown";
  const e = err as { name?: string; kind?: string; status?: number };
  if (e.kind) return `${(e.name ?? "error").replace(/Error$/, "").toLowerCase()}_${e.kind}`;
  if (e.status) return `${(e.name ?? "error").replace(/Error$/, "").toLowerCase()}_${e.status}`;
  return (e.name ?? "error").toLowerCase();
}
