
const ITERATIONS = 100000;

function toBase64(bytes) {
  return btoa(String.fromCharCode(...bytes));
}

function fromBase64(value) {
  return Uint8Array.from(atob(value), c => c.charCodeAt(0));
}

async function deriveHash(password, salt, iterations) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    key,
    256
  );

  return new Uint8Array(bits);
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await deriveHash(password, salt, ITERATIONS);

  return `pbkdf2$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

export async function verifyPassword(password, stored) {
  try {
    const [algorithm, rounds, saltText, hashText] = stored.split("$");

    if (algorithm !== "pbkdf2") return false;

    const iterations = Number(rounds);
    if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 500000) {
      return false;
    }

    const salt = fromBase64(saltText);
    const expected = fromBase64(hashText);

    if (salt.length !== 16 || expected.length !== 32) return false;

    const actual = await deriveHash(password, salt, iterations);

    let diff = 0;
    for (let i = 0; i < actual.length; i++) {
      diff |= actual[i] ^ expected[i];
    }

    return diff === 0;
  } catch {
    return false;
  }
}
