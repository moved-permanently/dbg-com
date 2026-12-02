/**
 * Token comparison for the token routes (order 118, docs/security-review.md): constant time,
 * whatever the lengths, by comparing the SHA-256 digests of both values byte by byte without an
 * early exit. An unset secret never matches. Pure (Web Crypto); tests:
 * test/dbg-edge-security-review.test.mjs.
 */
const digest = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s))));

/** whether `given` equals the configured `want` (false when either is empty) */
export async function sameSecret(given, want) {
  if (typeof given !== 'string' || typeof want !== 'string' || !given || !want) return false;
  const [a, b] = await Promise.all([digest(given), digest(want)]);
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i]; // eslint-disable-line no-bitwise
  return diff === 0;
}

/** whether the request carries `Authorization: Bearer <want>` */
export async function bearerOk(request, want) {
  const auth = request.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return false;
  return sameSecret(auth.slice('Bearer '.length), want);
}
