// Invite tokens (D-012): 256 random bits, shown once in the link. The database
// keeps only the SHA-256; a random token needs no slow hash.
import { createHash, randomBytes } from 'node:crypto';

export function newInviteToken() {
  return randomBytes(32).toString('base64url');
}

export function hashInviteToken(token) {
  return createHash('sha256').update(token).digest('hex');
}
