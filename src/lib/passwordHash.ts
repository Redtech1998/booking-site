import crypto from "crypto";

const SCRYPT_PREFIX = "scrypt$";

export function isHashedPassword(stored?: string | null): boolean {
  return typeof stored === "string" && stored.startsWith(SCRYPT_PREFIX);
}

/**
 * Hashes a plaintext password using random 16-byte salt + Node built-in scrypt.
 */
export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `${SCRYPT_PREFIX}${salt}$${derived}`;
}

/**
 * Verifies a password against either scrypt$salt$hash OR legacy plaintext (timing-safe).
 */
export function verifyPassword(
  input: string,
  stored?: string | null
): { valid: boolean; needsRehash: boolean } {
  if (!stored || !input) return { valid: false, needsRehash: false };

  const trimmedInput = input.trim();
  if (isHashedPassword(stored)) {
    const parts = stored.split("$");
    if (parts.length !== 3) return { valid: false, needsRehash: false };
    const [, salt, hexHash] = parts;
    try {
      const expected = Buffer.from(hexHash, "hex");
      const actual = crypto.scryptSync(input, salt, 64);
      if (actual.length === expected.length && crypto.timingSafeEqual(actual, expected)) {
        return { valid: true, needsRehash: false };
      }
      if (trimmedInput !== input) {
        const trimmedActual = crypto.scryptSync(trimmedInput, salt, 64);
        if (
          trimmedActual.length === expected.length &&
          crypto.timingSafeEqual(trimmedActual, expected)
        ) {
          return { valid: true, needsRehash: false };
        }
      }
    } catch {
      return { valid: false, needsRehash: false };
    }
    return { valid: false, needsRehash: false };
  }

  // Legacy plaintext check (triggers transparent auto-upgrade on login)
  const valid = stored === input || stored === trimmedInput;
  return { valid, needsRehash: valid };
}
