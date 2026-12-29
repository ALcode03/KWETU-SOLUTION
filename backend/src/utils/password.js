import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const UPPERCASE_REGEX = /[A-Z]/;

// scrypt cost parameters (OWASP interactive-login profile). Parameters are stored
// inside each hash so future cost increases never break existing accounts.
const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_MAXMEM = 128 * 1024 * 1024;
const KEY_LENGTH = 64;

// Legacy hashes written before parameter encoding: scrypt$<salt>$<hash> with N=16384.
const LEGACY_N = 16384;
const LEGACY_SCRYPT_MAXMEM = 64 * 1024 * 1024;

const DUMMY_SALT = "0".repeat(32);
const DUMMY_HASH_HEX = "0".repeat(KEY_LENGTH * 2);

function deriveKey(password, salt, { N, r, p, maxmem }) {
  return scryptAsync(password, salt, KEY_LENGTH, { N, r, p, maxmem });
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derived = await deriveKey(password, salt, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived.toString("hex")}`;
}

function parseStoredHash(storedHash) {
  const parts = String(storedHash || "").split("$");
  if (parts[0] !== "scrypt") return null;

  let N = LEGACY_N;
  let r = SCRYPT_R;
  let p = SCRYPT_P;
  let maxmem = LEGACY_SCRYPT_MAXMEM;
  let salt;
  let hex;

  if (parts.length === 3) {
    [, salt, hex] = parts;
  } else if (parts.length === 6) {
    const [, nStr, rStr, pStr, saltPart, hexPart] = parts;
    salt = saltPart;
    hex = hexPart;
    N = Number(nStr);
    r = Number(rStr);
    p = Number(pStr);
    // Bound parameters so a malformed DB value cannot request unbounded CPU/memory.
    if (
      !Number.isInteger(N) || N < 16384 || N > 131072 || (N & (N - 1)) !== 0 ||
      !Number.isInteger(r) || r < 1 || r > 16 ||
      !Number.isInteger(p) || p < 1 || p > 4
    ) {
      return null;
    }
    maxmem = Math.min(512 * 1024 * 1024, Math.max(SCRYPT_MAXMEM, 128 * N * r * 2));
  } else {
    return null;
  }

  if (!salt || !/^[0-9a-f]+$/i.test(salt) || !hex || !/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) {
    return null;
  }

  const expected = Buffer.from(hex, "hex");
  if (expected.length < 16 || expected.length > 128) return null;

  return { salt, expected, N, r, p, maxmem };
}

export async function verifyPassword(password, storedHash) {
  const parsed = parseStoredHash(storedHash);
  if (!parsed || typeof password !== "string") return false;

  const actual = await deriveKey(password, parsed.salt, {
    N: parsed.N,
    r: parsed.r,
    p: parsed.p,
    maxmem: parsed.maxmem,
  });

  return actual.length === parsed.expected.length && timingSafeEqual(actual, parsed.expected);
}

// Always performs a full scrypt derivation (against a dummy hash for unknown
// emails) so login response timing does not reveal whether an account exists.
export async function verifyPasswordConstantTime(password, storedHash) {
  if (storedHash) return verifyPassword(password, storedHash);
  const actual = await deriveKey(String(password ?? ""), DUMMY_SALT, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  });
  return timingSafeEqual(actual, Buffer.from(DUMMY_HASH_HEX, "hex"));
}

// Returns a list of password validation error messages (empty when valid).
// Used by registration validation so client and server rules match exactly.
export function getPasswordPolicyErrors(password) {
  if (typeof password !== "string") {
    return ["Password must be between 8 and 128 characters."];
  }

  const errors = [];
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    errors.push(`Password must be between ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters.`);
  } else if (!UPPERCASE_REGEX.test(password)) {
    errors.push("Password must include at least one capital letter (A-Z).");
  }
  return errors;
}
