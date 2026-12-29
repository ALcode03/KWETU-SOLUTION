// Minimal structured logger with secret redaction. Never logs request bodies,
// Authorization headers, passwords, tokens, or full database URLs.

const SENSITIVE_KEY = /(password|token|secret|authorization|cookie|api[-_]?key|private[-_]?key)/i;

export function redactString(value) {
  return String(value)
    // Mask passwords inside postgres://user:password@host URLs.
    .replace(/(postgres(?:ql)?:\/\/[^:/@\s]+:)[^@\s]+(@)/gi, "$1***$2")
    // Mask JWT-like strings.
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, "[redacted-jwt]");
}

function sanitize(value, depth = 0) {
  if (depth > 4) return "[depth-limit]";
  if (typeof value === "string") return redactString(value);
  if (value === null || value === undefined || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitize(item, depth + 1));
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      code: value.code,
      message: redactString(value.message),
    };
  }
  if (typeof value === "object") {
    const out = {};
    for (const [key, val] of Object.entries(value).slice(0, 30)) {
      out[key] = SENSITIVE_KEY.test(key) ? "[redacted]" : sanitize(val, depth + 1);
    }
    return out;
  }
  return String(value);
}

function write(level, message, meta) {
  const entry = {
    level,
    time: new Date().toISOString(),
    message: redactString(message),
    ...(meta !== undefined ? { meta: sanitize(meta) } : {}),
  };
  const line = JSON.stringify(entry);
  if (level === "error") process.stderr.write(`${line}\n`);
  else if (level === "warn") process.stderr.write(`${line}\n`);
  else process.stdout.write(`${line}\n`);
}

export const logger = {
  info(message, meta) {
    write("info", message, meta);
  },
  warn(message, meta) {
    write("warn", message, meta);
  },
  error(message, meta) {
    write("error", message, meta);
  },
};
