// Owner-token auth. There is no login: a random token is the only proof
// a user owns their published wrap / globe pin. We store only the SHA-256
// of (salt + token). The token itself is returned once, at publish time,
// and never stored or logged.
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';

export function generateOwnerToken(): string {
  return randomBytes(32).toString('base64url');
}

function salt(): string {
  // OWNER_TOKEN_SALT must be set in production. Without it the hash still
  // works, but rotating the salt would invalidate every token.
  return process.env.OWNER_TOKEN_SALT ?? '';
}

export function hashOwnerToken(token: string): string {
  return createHash('sha256').update(`${salt()}:${token}`).digest('hex');
}

export function verifyOwnerToken(token: string, hash: string): boolean {
  const candidate = Buffer.from(hashOwnerToken(token));
  const expected = Buffer.from(hash);
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}
