import { createHash, randomBytes } from 'node:crypto';

export const RESET_TOKEN_TTL_MS = 20 * 60 * 1000;
export const GENERIC_RESET_MESSAGE = 'If an account exists for that email, reset instructions will be sent if the email service accepts the request.';
export function createResetToken() {
  const token = randomBytes(32).toString('hex');
  return { token, tokenHash: createHash('sha256').update(token).digest('hex') };
}
export function hashResetToken(token) {
  return createHash('sha256').update(token).digest('hex');
}
export function normalizeEmail(email) {
  return email.trim().toLowerCase();
}
export function isStrongPassword(password) {
  return typeof password === 'string' && password.length >= 10 && password.length <= 72 &&
    Buffer.byteLength(password, 'utf8') <= 72 && /[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password);
}
