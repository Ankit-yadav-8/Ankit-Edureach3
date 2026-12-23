import crypto from "node:crypto";
import bcrypt from "bcryptjs";

const SCRYPT_PREFIX = "$scrypt$";
const SCRYPT_COST = 16384; // N = 2^14 (~12-20ms in native C++ threadpool)
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;

function scryptAsync(password, saltHex, N, r, p) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(
      String(password),
      Buffer.from(saltHex, "hex"),
      KEY_LEN,
      { N, r, p, maxmem: 32 * 1024 * 1024 },
      (err, derived) => {
        if (err) reject(err);
        else resolve(derived);
      }
    );
  });
}

/**
 * Hashes a new password asynchronously in native C++ (libuv threadpool)
 * instead of pure-JS bcryptjs, cutting signup/login CPU block by 10x+.
 */
export async function hashPassword(password) {
  const saltHex = crypto.randomBytes(16).toString("hex");
  const derived = await scryptAsync(password, saltHex, SCRYPT_COST, SCRYPT_R, SCRYPT_P);
  return `${SCRYPT_PREFIX}${SCRYPT_COST}$${SCRYPT_R}$${SCRYPT_P}$${saltHex}$${derived.toString("hex")}`;
}

/**
 * Verifies against both new `$scrypt$` hashes and existing `$2a$`/`$2b$` bcrypt hashes.
 */
export async function verifyPassword(password, storedHash) {
  const h = String(storedHash || "");
  if (!h) return false;

  if (h.startsWith(SCRYPT_PREFIX)) {
    const parts = h.slice(SCRYPT_PREFIX.length).split("$");
    if (parts.length !== 5) return false;
    const N = Number(parts[0]);
    const r = Number(parts[1]);
    const p = Number(parts[2]);
    const saltHex = parts[3];
    const hashHex = parts[4];
    if (!N || !r || !p || !saltHex || !hashHex) return false;

    const derived = await scryptAsync(password, saltHex, N, r, p);
    const expected = Buffer.from(hashHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  return bcrypt.compare(String(password || ""), h);
}

export function needsPasswordUpgrade(storedHash) {
  return !String(storedHash || "").startsWith(SCRYPT_PREFIX);
}
