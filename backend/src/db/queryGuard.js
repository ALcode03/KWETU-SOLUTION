// Defense-in-depth SQL safety guard applied to EVERY query executed through pool.js
// (both direct pool queries and transaction-scoped client queries).
//
// What it enforces before SQL ever reaches PostgreSQL:
//  1. SQL must be a primitive string (never a query-config object or non-string).
//  2. No stacked SQL statements (no `;` outside string literals/comments).
//  3. Positional placeholders ($1, $2, ...) must match the params array arity exactly,
//     so no query can run with unbound placeholders or unexpected extra values.
//  4. Parameter values must be primitive scalars, Date, Buffer, or arrays of scalars
//     (for `= ANY($1::bigint[])` / `= ANY($1::text[])`).
//
// Combined with static literal SQL strings in src/repositories/* (no `${...}` interpolation)
// and PostgreSQL's extended query protocol (Parse/Bind separates SQL text from values),
// user-controlled input is treated strictly as data, never as SQL syntax.

function stripLiteralsAndComments(sql) {
  let out = "";
  let i = 0;
  const n = sql.length;

  while (i < n) {
    const ch = sql[i];

    // Line comment: -- until newline
    if (ch === "-" && sql[i + 1] === "-") {
      i += 2;
      while (i < n && sql[i] !== "\n") i += 1;
      continue;
    }

    // Block comment: /* ... */
    if (ch === "/" && sql[i + 1] === "*") {
      i += 2;
      while (i < n && !(sql[i] === "*" && sql[i + 1] === "/")) i += 1;
      i += 2;
      continue;
    }

    // Single-quoted string literal ('' escapes a quote)
    if (ch === "'") {
      i += 1;
      while (i < n) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          i += 1;
          break;
        }
        i += 1;
      }
      out += "''";
      continue;
    }

    // Dollar-quoted string literal ($tag$ ... $tag$ or $$ ... $$)
    if (ch === "$") {
      const match = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
      if (match) {
        const tag = match[0];
        const end = sql.indexOf(tag, i + tag.length);
        i = end === -1 ? n : end + tag.length;
        continue;
      }
    }

    out += ch;
    i += 1;
  }

  return out;
}

function isAllowedParamValue(value) {
  if (value === null || value === undefined) return true;
  const t = typeof value;
  if (t === "string" || t === "number" || t === "boolean") return true;
  if (value instanceof Date || Buffer.isBuffer(value)) return true;
  if (Array.isArray(value)) return value.every(isAllowedParamValue);
  return false;
}

export function assertSafeParameterizedQuery(text, params = []) {
  if (typeof text !== "string" || text.trim().length === 0) {
    throw new Error("SQL safety guard: query text must be a non-empty string literal.");
  }
  if (text.includes("\0")) {
    throw new Error("SQL safety guard: NUL bytes are not allowed in SQL text.");
  }
  if (!Array.isArray(params)) {
    throw new Error("SQL safety guard: query params must be an array of parameter values.");
  }
  if (!params.every(isAllowedParamValue)) {
    throw new Error("SQL safety guard: unsupported parameter value type.");
  }

  const codeOnly = stripLiteralsAndComments(text);
  if (codeOnly.includes(";")) {
    throw new Error("SQL safety guard: multiple/stacked SQL statements are not allowed.");
  }

  const matches = codeOnly.match(/\$[0-9]+/g) || [];
  let maxIndex = 0;
  for (const m of matches) {
    const idx = Number(m.slice(1));
    if (!Number.isInteger(idx) || idx < 1 || idx > 65535) {
      throw new Error("SQL safety guard: invalid positional placeholder.");
    }
    if (idx > maxIndex) maxIndex = idx;
  }

  if (maxIndex !== params.length) {
    throw new Error(
      `SQL safety guard: query has $${maxIndex} placeholders but ${params.length} parameter values were provided.`,
    );
  }

  return true;
}
